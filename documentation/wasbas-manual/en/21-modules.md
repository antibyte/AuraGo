---
id: modules
title: Modules and projects
summary: Split a program into files, import them, control what they share and set up a project with wasbas.json.
---

A small program fits in one file. A larger one does not. Once a program has a few hundred lines, you want the drawing
code in one file, the game rules in another and the sound code in a third. A *module* is one of those files. Each file
with the extension `.bas` is a module, and the `Import` statement brings the names of one module into another. This
chapter shows how modules are named and imported, how `Public` and `Private` control what a module shares, how a
project is set up and which modules WasBas provides for you.

## One file, one module

A module takes its name from its file. The file `helper.bas` is the module `helper`, and the file name is not case
sensitive, so `Helper` and `helper` name the same module. A file name must start with a letter, and it may contain
only letters, digits and underscores.

One module is the *entry* module. Its statements run when the program starts, and it is usually called `main.bas`. The
other modules contribute declarations, such as procedures, types and constants, and they do not run statements of
their own. The next example shows a project of two files. The entry module imports the second one, and the examples in
this chapter use the same form:

```basic project="greeter" file="main.bas"
Import Helper
Hello
Print "twice: " & Helper.Twice(21)
```
```basic project="greeter" file="helper.bas"
Public Sub Hello()
    Print "hello from the helper"
End Sub

Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
hello from the helper
twice: 42
```

The project has two blocks, one for each file. The output block follows the last block of the project, because the
program runs once for the whole project. The first line of the entry module imports `Helper`, and the second line calls
`Hello` without a prefix, because `Hello` is a `Public` name of the imported module.

## Importing a module

`Import` takes the name of a module, and it brings that module's `Public` names into the importing file. An `Import`
must come before every statement of the file, apart from `Option` lines and other `Import` lines. An `Import` placed
after a statement is an error, WB1030, and the import is not used:

```basic error=WB1030 title="An Import after a statement"
' Mistake: Import must come before every other statement
Print "starting"
Import Helper
```

Imports are direct. If `main` imports `helper`, and `helper` imports `tools`, `main` cannot use the names of `tools`
unless it imports `tools` itself. This keeps the names that a file uses visible in its own list of imports.

### Qualified names

A name from an imported module can be used alone, as `Hello` in the first example, or with the module name in front of
it, as `Helper.Hello`. The qualified form makes the source of a name clear, and it is needed when two imported modules
have a `Public` name of the same spelling. The unqualified name then gives error WB2119, because the compiler cannot
tell which one you mean:

```basic project="qualified" file="main.bas"
Import Alpha
Import Beta
Print Alpha.Label()
Print Beta.Label()
```
```basic project="qualified" file="alpha.bas"
Public Function Label() As String
    Return "from alpha"
End Function
```
```basic project="qualified" file="beta.bas"
Public Function Label() As String
    Return "from beta"
End Function
```
```output
from alpha
from beta
```

### Module paths and folders

An `Import` names a path made of parts separated by dots. Each part but the last is a folder, and the last part is the
file name. The folders are taken relative to the folder of the entry file. So `Import Engine.Physics` refers to the file
`engine/physics.bas`, and `Import Physics` refers to `physics.bas` in the entry folder:

```basic fragment title="Module paths"
' Import Engine.Physics looks for engine/physics.bas next to the entry file
Import Engine.Physics
Print Physics.Gravity()
```

The qualifier of such an import is the last part of the path, so the module above is used as `Physics`.

## Public and Private

A name declared at the top level of a module is `Private` by default. A `Private` name is visible only inside its own
module, so the importing file cannot see it. To share a name, mark it `Public`. A `Public` name can be a `Dim`, a
`Const`, a `Sub`, a `Function` or a `Type`. The short form `Public name As Type` also works for a variable.

The example below shows both kinds of name in one module. The importing file uses the public variable and the public
function, and the private variable stays inside the module:

```basic project="visibility" file="main.bas"
Import Helper
Print "total: " & Helper.total
Print "twice: " & Helper.Twice(7)
```
```basic project="visibility" file="helper.bas"
Private Dim secret As Integer = 42
Public Dim total As Integer = 7

Public Function Twice(n As Integer) As Integer
    Return (n + secret - 42) * 2
End Function
```
```output
total: 7
twice: 14
```

The function `Twice` uses the private variable `secret` inside the module, which is allowed. Only the code of the importing
file is restricted. The next example reaches for the private variable from outside, and the compiler stops:

```basic error=WB2121 project="privacy" file="main.bas"
Import Helper
Print Helper.secret
```
```basic project="privacy" file="helper.bas"
Private Dim secret As Integer = 42
```

The compiler reports the private member with WB2121. A name that the module does not declare at all gives WB2120,
which says that the module has no public member of that name.

> [!NOTE]
> `Public` and `Private` are allowed only at the top level of a module. A `Public` or `Private` inside a `Sub` or a
> `Function` is an error, WB1019.

### Declarations only in other modules

A module that is imported may contain only declarations at its top level: `Dim`, `Const`, `Class`, `Sub`, `Function`,
`Type`, `Interface` and `Enum`. A plain statement such as `Print` at the top level of an imported module is an error,
WB4003, because the statement would have no clear time to run. The entry module can have statements, of course.

## Initialization order

The top level of a module can have a `Dim` with an initial value. Those initial values run before the statements of the
entry module, in the order of the imports. The next project shows the order. The helper prints during its
initialization, and the entry module prints afterward:

```basic project="startup" file="main.bas"
Import Helper
Print "main: start"
Print "label: " & Helper.label
```
```basic project="startup" file="helper.bas"
Public Function Announce(text As String) As String
    Print "helper: " & text
    Return text
End Function

Public Dim label As String = Announce("initialized")
```
```output
helper: initialized
main: start
label: initialized
```

The `Dim` in the helper runs before the first line of `main.bas`. That is why `helper: initialized` comes first in the
output. Keep the initial values of a module simple, because the code of another module may run during the start of the
program in an order that is hard to read.

## Project files

A project is the set of `.bas` files in one folder, and it may have a file named `wasbas.json` beside them. The file
tells WasBas which module starts the program and which options apply. Every field is optional:

```text
{
  "entry": "main.bas",
  "options": {
    "checked": true,
    "explicit": true
  }
}
```

The fields have these meanings:

- `entry` names the entry module. Without this field, WasBas uses `src/main.bas` if it exists, then `main.bas`, and
  then the only `.bas` file of the project, if there is only one.
- `options.checked` turns on integer overflow checks, so that an overflow stops the program with error 6. Its default is
  false, and the program then wraps around as described in [[math]].
- `options.explicit` requires every name to be declared before use. Its default is true.
- `dialect` selects the dialect of the files that do not start with a `'$DIALECT` line. `"qb"` selects QB mode, and
  `"modern"` the default dialect. Without the field, the default dialect applies.

A field that WasBas does not know gives the warning WB6003, and the program still runs. A project may contain at most 200
`.bas` files, which gives error WB5005 beyond that count, and its sources may not exceed 2 MiB in total.

> [!QBASIC]
> QBASIC programs use `On Error` and `Resume` for error handling. They work in QB mode, which the field `dialect` or a
> `'$DIALECT: QB` line selects. In the default dialect, use `Try` and `Catch`, as chapter [[errors]] shows.

## Prelude modules

WasBas comes with a *prelude*, a set of modules that the language provides without any file of your own. You do not
`Import` them. The prelude covers three areas:

- Exceptions: the classes `Exception` and `RuntimeError`, described in chapter [[exceptions]].
- Collections: the generic classes [[list]], [[map]], `Set`, `Queue` and `Stack`.
- Vectors: the types [[vec2]] and `Vec3`, which are used for positions and directions.

The next program uses `Vec2` without any `Import` line. The `Vec2` constructor takes two numbers, and the type has
methods and operators, as the next section explains:

```basic title="Vectors from the prelude"
' Vec2 comes from the prelude, so no Import is needed
Dim trip As Vec2 = Vec2(3, 4)
Dim unit As Vec2 = trip.Normalized()
Print "length: " & trip.Length()
Print "unit: " & unit.X & ", " & unit.Y
Print "dot: " & trip.Dot(Vec2(2, -1))
Dim moved As Vec2 = trip + Vec2(1, 1)
Print "moved: " & moved.X & ", " & moved.Y
```
```output
length: 5
unit: 0.6, 0.8
dot: 2
moved: 4, 5
```

`Length` gives the distance from the origin, and `Normalized` gives a vector of length 1 in the same direction. `Dot`
multiplies the matching parts of two vectors and adds them up. The `+` operator adds two vectors part by part.

The collections of the prelude are generic, which means that the type of their items is written in the declaration, as
`List(Of Vec2)`. A `List` keeps its items in the order in which you added them, and its `Count` property gives the number
of items:

```basic title="A list of vectors"
' A generic List that stores Vec2 values in the order they were added
Dim place As New List(Of Vec2)
place.Add(Vec2(0, 0))
place.Add(Vec2(3, 4))
Print "count: " & place.Count
Dim second As Vec2 = place(1)
Print "second length: " & second.Length()
```
```output
count: 2
second length: 5
```

The prelude modules are compiled only when a program uses one of their names. They are not part of every program, and a
program that does not mention `List` does not pay for it.

## Names that are reserved

A name that starts with two underscores, such as `__Helper`, is reserved for WasBas. The compiler gives error WB2001 for
such a name in your own code. The prelude uses these names internally, so you must not choose them.

## Common mistakes

The most common mistake with modules is a missing module. The name in `Import` must match a `.bas` file in the project,
and if it does not, the compiler reports WB6005 and names the path it looked for:

```basic error=WB6005 title="A module that does not exist"
' Mistake: there is no file missing.bas in the project
Import Missing
Print "never reached"
```

A second mistake is a cycle of imports. Two modules that import each other make a loop that WasBas cannot load, and the
compiler reports the loop with WB4002. The next project has a cycle, and the error block shows its message, which
lists the modules of the cycle:

```basic error=WB4002 project="cycle" file="main.bas"
Import Alpha
Print "never reached"
```
```basic project="cycle" file="alpha.bas"
Import Beta
Public Sub Ping()
    Print "ping"
End Sub
```
```basic project="cycle" file="beta.bas"
Import Alpha
Public Sub Pong()
    Print "pong"
End Sub
```

The fix is to move the shared declarations into a third module that both modules import. Then the imports form a line
instead of a loop.

The third mistake is a `Public` declaration inside a procedure, which is WB1019. Visibility belongs to the top level of
a module:

```basic error=WB1019 title="Public inside a Sub"
' Mistake: Public declares a module-level name, not a local one
Sub Demo()
    Public count As Integer
End Sub
```

## Summary

- Each `.bas` file is a module named after its file. The entry module holds the statements that run first.
- `Import` must come before every other statement. It brings in the `Public` names of the module.
- A name may be used alone or qualified with its module name, as `Helper.Hello`. Two imports that share a name need the
  qualified form.
- `Import Engine.Physics` looks for `engine/physics.bas` beside the entry file.
- Top-level names are `Private` by default. `Public` shares a `Dim`, `Const`, `Sub`, `Function`, `Type` or variable.
- Imported modules hold declarations only. Their `Dim` initial values run before the entry module starts.
- `wasbas.json` may set the entry module and the `checked` and `explicit` options.
- The prelude gives you exceptions, collections and vectors without an `Import`.

## Exercises

1. Create a project with `main.bas` and `greetings.bas`. The module `greetings` holds a `Public Function Greet(name As
   String) As String` that returns `"Hello, " & name`. Print the greeting for `"Ada"`.
2. Add a `Private Dim` to the module of exercise 1 and show that the entry module cannot read it. Write the error
   block with WB2121.
3. Explain in the solution why an `Import` placed after a `Print` is an error, and show the fixed order.
4. Use the prelude type [[vec2]] to find the length of the vector from (1, 1) to (4, 5). Compute the difference with `-`,
   and print the length.
5. Write a `Public Dim` of type `Integer` in a helper module, set to 10, and a `Public Sub` that doubles it. Call the
   sub from the entry module and print the new value.

## Solutions

### Exercise 1

The module returns the text, and the entry module prints it. The qualified form is used, so the source of the name is
clear:

```basic project="solution-greet" file="main.bas"
Import Greetings
Print Greetings.Greet("Ada")
```
```basic project="solution-greet" file="greetings.bas"
Public Function Greet(name As String) As String
    Return "Hello, " & name
End Function
```
```output
Hello, Ada
```

### Exercise 2

The private variable belongs to the module, so the entry module gets error WB2121 when it reads it:

```basic error=WB2121 project="solution-private" file="main.bas"
Import Greetings
Print Greetings.salutation
```
```basic project="solution-private" file="greetings.bas"
Private Dim salutation As String = "Hello, "

Public Function Greet(name As String) As String
    Return salutation & name
End Function
```

### Exercise 3

An `Import` must come before every statement, because the names of the imported module must be known before the
statements of the file are checked. A `Print` before the `Import` is therefore an error, WB1030. The fix is to move the
`Import` to the top:

```basic project="solution-import" file="main.bas"
' The Import comes before the Print
Import Helper
Print "starting"
Hello
```
```basic project="solution-import" file="helper.bas"
Public Sub Hello()
    Print "hello from the helper"
End Sub
```
```output
starting
hello from the helper
```

### Exercise 4

The difference of two vectors is a vector, and its length is the distance between the points. The difference of (4, 5)
and (1, 1) is (3, 4), which has length 5:

```basic title="Solution 4: distance with vec2"
' The distance from (1, 1) to (4, 5) is the length of the difference vector
Dim a As Vec2 = Vec2(1, 1)
Dim b As Vec2 = Vec2(4, 5)
Dim delta As Vec2 = b - a
Print "distance: " & delta.Length()
```
```output
distance: 5
```

### Exercise 5

The sub changes the public variable of its own module. The entry module reads the new value through the qualified name:

```basic project="solution-double" file="main.bas"
Import Counter
Doubler
Print "value: " & Counter.value
```
```basic project="solution-double" file="counter.bas"
Public Dim value As Integer = 10

Public Sub Doubler()
    value = value * 2
End Sub
```
```output
value: 20
```

## Import aliases

Use `Import U = Util` to refer to the imported module as `U`. The form `Import Util As U` has the same effect. The alias is local to the importing module and may qualify public names, such as `U.Answer` or `U.Box(Of Integer)`.

## Namespaces

Use `Namespace Model` and `End Namespace` to group declarations in a named scope. Public declarations can be accessed with a qualifier such as `Model.Point`. A local alias such as `Import M = Model` provides another name for the scope.

A dotted declaration opens each scope in order. You can also nest blocks and reopen a scope in the same file. Inner declarations can refer to public names from the surrounding scopes. The alias below selects one particular scope.

```basic title="Referring to a nested namespace"
Import G = Model.Geometry
Namespace Model
    Public Const Scale = 2
    Namespace Geometry
        Public Function Width(n As Integer) As Integer
            Return Scale * n
        End Function
    End Namespace
End Namespace
Namespace Model.Geometry
    Public Const Units = 5
End Namespace
Print G.Width(Model.Geometry.Units)
```

For the same declarations in `lib.bas`, use `Import G = Lib.Model.Geometry` in the calling file. An alias belongs to the importing scope. Qualifying a name does not expose private declarations.
