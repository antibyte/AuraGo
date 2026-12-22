---
id: procedures
title: Procedures and parameters
summary: Sub and Function, ByVal and ByRef, Optional and named arguments, Static locals, scope and recursion.
---

A procedure is a named block of statements that you can call from several places in a program. A `Sub` does a job and
returns nothing. A `Function` does a job and gives back a value. Procedures take parameters, which are the values that
the caller hands over, and a caller may pass them by value or by reference. This chapter describes every part of
that: the declarations, the parameter modes, the optional and named arguments, the rules for local and global names,
the `Static` locals that keep their value between calls, and recursion. Arrays as parameters are covered in [[arrays]],
and the rules for user-defined types and classes are covered in [[classes]].

## Sub and Function

A `Sub` is called as a statement. A `Function` is called inside an expression, and it gives back one value that its
declaration names.

```syntax
Sub name([parameters])
    statements
End Sub

Function name([parameters]) As type
    statements
End Function
```

```basic title="A Sub and a Function"
Sub Greet(name As String)
    Print "Hi "; name
End Sub
Function Square(n As Integer) As Integer
    Return n * n
End Function
Greet "Ann"
Print Square(7)
```
```output
Hi Ann
 49
```

A Sub is called either by its name followed by the arguments, as in `Greet "Ann"`, or with the keyword `Call`, as in
`Call Greet("Ann")`. When the arguments are in parentheses, `Call` is needed only for clarity. A `Function` is usually
called inside an expression, and its parentheses are required when it takes arguments.

### Returning a value

A `Function` gives its value in one of two ways. The `Return` statement ends the function and gives the value that
follows it. Alternatively, you may assign the value to the function's own name, which sets the result without ending
the function. The bare name on the right side reads the result so far.

```basic title="Two ways to give a result"
Function SumTo(n As Integer) As Long
    Dim i As Integer
    For i = 1 To n
        SumTo = SumTo + i
    Next
End Function
Function Label(n As Integer) As String
    Label = "#"
    If n > 0 Then Label = Label & n
End Function
Print SumTo(100)
Print Label(5); Label(0)
```
```output
 5050
#5#
```

The `Return` rules are checked. A `Sub` may not return a value, which is WB1022. A `Function` must return a value, so a
bare `Return` in a `Function` is WB1023. A `Return` at the top level of a program is WB1024.

```basic error=WB1022
Sub Show()
    Return 5
End Sub
```

`Exit Sub` leaves a Sub at once, and `Exit Function` leaves a Function, and in a Function the result is the value
assigned so far. A `Return` in the body of a Function is the more usual way to finish it.

```basic title="Exit Sub and an early Return"
Sub Show(n As Integer)
    If n < 0 Then
        Print "negative"
        Exit Sub
    End If
    Print "value"; n
End Sub
Function FindFirst(limit As Integer) As Integer
    Dim i As Integer
    For i = 1 To limit
        If i * i > 20 Then Return i
    Next
    Return -1
End Function
Show(-4)
Show(2)
Print FindFirst(10)
Print FindFirst(3)
```
```output
negative
value 2
 5
-1
```

## Parameters by value and by reference

Each parameter is either `ByVal` or `ByRef`. Without a keyword, a parameter is `ByVal`.

A `ByVal` parameter receives a copy of the argument. The procedure may change its copy freely, and the caller's variable
stays the same.

A `ByRef` parameter works differently. When the call starts, the value of the argument is copied into the parameter. When
the procedure returns, the parameter's final value is copied back into the caller's variable. So a `ByRef` parameter
changes the argument only at the end of the call, and the caller sees the result after the call returns.

```basic title="ByVal keeps the caller's value, ByRef copies it back"
Sub Change(x As Integer, ByVal s As String)
    x = 99
    s = "changed"
    Print x; s
End Sub
Dim a As Integer = 1
Dim t As String = "orig"
Change a, t
Print a; t
Dim g As Integer = 1
Sub SetBoth(ByRef x As Integer)
    x = 10
    g = 20
    Print "inside"; x; g
End Sub
SetBoth g
Print "after"; g
```
```output
 99changed
 1orig
inside 10 20
after 10
```

The first call passed both arguments by value, because `x` has no keyword and so is `ByVal` by default. The changes stayed
inside `Change`, and `a` and `t` kept their values. The second call uses a `ByRef` parameter. Inside `SetBoth`, `g` was
set to 20 directly, and `x` was set to 10. When the procedure returned, the value of `x` was copied back into `g`, so the
last line prints 10 and overwrites the 20.

> [!WARNING]
> A `ByRef` argument must have exactly the same type as the parameter. Passing an `Integer` to a `ByRef Long` parameter is
> WB2015. Use a variable of the right type, or pass the value `ByVal` if the procedure does not need to change it.

```basic error=WB2015
Sub Take(ByRef v As Long)
    v = 1
End Sub
Dim n As Integer
Take n
```

An argument that is not a variable, such as `v + 0` or the literal `5`, has no variable to copy back. It is passed in a
temporary. The procedure works on the temporary, and nothing is copied back to the caller, so the caller's variable keeps
its value.

```basic title="A temporary for an expression argument"
Sub Bump(ByRef x As Integer)
    x += 100
    Print x
End Sub
Dim v As Integer = 1
Bump v + 0
Print v
Bump 5
Bump v
Print v
```
```output
 101
 1
 105
 101
 101
```

An element of an array or a field of a user-defined type is a variable, so it can be passed `ByRef` and it is copied back
to its place. This is the same rule as for a plain variable.

An array parameter shares the caller's array by default and with `ByRef`. Explicit `ByVal` gives the procedure a private
copy with the same bounds and contents. See [[arrays]] and [[CopyArray]].

## Optional parameters

An `Optional` parameter may be omitted by the caller. It needs a constant default value, which is used when the argument
is left out.

```syntax
Sub name(required As type, Optional name As type = constant)
```

Once a parameter is `Optional`, every parameter after it must also be `Optional`. A required parameter after an optional
one is WB2012. An `Optional` parameter without a `= value` default is WB2013. A default that names a variable, such as
`Optional n As Integer = k` with a module variable `k`, is WB2001 instead, because the default is evaluated where the
signature is declared, and the module variable is not in scope there. Write a literal default, such as `= 2`.

```basic title="Optional parameters and their defaults"
Sub Show(text As String, Optional times As Integer = 2, Optional sep As String = "-")
    Dim i As Integer
    Dim s As String
    For i = 1 To times
        s = s & text
        If i < times Then s = s & sep
    Next
    Print s
End Sub
Function Area(w As Double, Optional h As Double = 1) As Double
    Return w * h
End Function
Show "ab"
Show "ab", 3
Show "ab", 3, "+"
Print Area(2.5); Area(2.5, 2)
```
```output
ab-ab
ab-ab-ab
ab+ab+ab
 2.5 5
```

The call `Show "ab"` omitted both optional arguments, so `times` was 2 and `sep` was `-`. In the last line, `Print Area(2.5);
Area(2.5, 2)` prints the two results with a semicolon, which puts them on one line.

## Named arguments

An argument may be given by name with the `:=` operator. Named arguments may follow the positional ones, and they may
come in any order. A named argument that is positional after a named one is WB1032. An argument name that the procedure
does not have is WB2126, and an argument given twice is WB2127.

```basic title="Named arguments in any order"
Function Tiles(w As Integer, Optional h As Integer = 1, Optional pad As String = ".") As String
    Dim s As String
    Dim i As Integer
    For i = 1 To w * h
        s = s & pad
    Next
    Return w & "x" & h & " " & s
End Function
Sub Greet(who As String, Optional greeting As String = "Hello", Optional mark As String = "!")
    Print greeting & ", " & who & mark
End Sub
Print Tiles(3)
Print Tiles(2, pad:="#")
Print Tiles(pad:="*", h:=2, w:=2)
Greet "Bob", mark:="?"
Greet greeting:="Hi", who:="Cy"
```
```output
3x1 ...
2x1 ##
2x2 ****
Hello, Bob?
Hi, Cy!
```

A call must supply every required parameter, and too many or too few arguments is WB2010. The arity rule applies
to named calls too, because a missing required parameter is an argument that was not supplied.

```basic error=WB2010
Function Square(n As Integer) As Integer
    Return n * n
End Function
Print Square(1, 2)
```

```basic error=WB1032
Function Tiles(w As Integer, Optional h As Integer = 1) As String
    Return "x"
End Function
Print Tiles(w:=2, 3)
```

A `ParamArray` parameter, which takes any number of extra arguments, must be the last parameter and must be one-dimensional.
Otherwise the declaration is WB2128.

## Scope

A name is visible in the block where it is declared, and in the blocks inside that block. There are three kinds of
variables in a program.

- A local variable is declared with `Dim` inside a procedure. It exists for one call of that procedure, and other
  procedures cannot see it.
- A top-level variable is declared with `Dim` outside every procedure in the entry file. Procedures can read and change it,
  as the examples above show. `Dim Shared` makes such a variable visible to the other files of a project, as described in
  [[modules]].
- A `Static` local is declared inside a procedure with `Static`, and it keeps its value between calls.

A local variable may have the same name as a top-level variable. Inside the procedure, the local name hides the global one.

```basic title="A local hides a global of the same name"
Dim x As Integer = 1
Sub Local1()
    Dim x As Integer = 50
    x += 1
    Print "local"; x
End Sub
Local1
Print "global"; x
```
```output
local 51
global 1
```

The statement `Dim x` inside the procedure creates a new variable, so the global `x` is unchanged. To change a global from
inside a procedure without a local of the same name, use the global's name with no `Dim`. A `Dim` for a name that is
already declared in the same scope is WB2002.

## Static locals

A `Static` local keeps its value between calls. Its initializer runs once, when the program starts, and it must be a
constant, or the checker reports WB2112. A `Static` statement outside a procedure is WB2016.

```basic title="Static locals keep their values"
Function NextId() As Integer
    Static counter As Integer = 100
    counter += 1
    Return counter
End Function
Sub Tick()
    Static n As Integer
    n += 1
    Print "tick"; n
End Sub
Print NextId(); NextId(); NextId()
Tick
Tick
```
```output
 101 102 103
tick 1
tick 2
```

Each `Static` variable belongs to its procedure, and no other procedure can see it. A procedure that is called recursively
shares its static locals among all of its calls.

## Recursion

A procedure may call itself. Each call has its own local variables and parameters, so the results of the nested calls do
not interfere. A recursive procedure needs a case that stops the recursion, or it runs out of stack.

```basic title="Factorial by recursion"
Function Fact(n As Integer) As Long
    If n <= 1 Then Return 1
    Return n * Fact(n - 1)
End Function
Dim i As Integer
For i = 0 To 20 Step 5
    Print i; Fact(i)
Next
```
```output
 0 1
 5 120
 10 3628800
 15 1307674368000
 20 2432902008176640000
```

When the recursion goes too deep, the program stops with runtime error 28, "Out of stack space". The example below
never reaches a stopping case.

```basic runtime-error=28
Function Down(n As Integer) As Integer
    Return Down(n + 1)
End Function
Print Down(0)
```

## Common mistakes

The mistakes below are the ones that the checker reports most often for procedures.

```basic error=WB2012
Sub Pair(Optional a As Integer = 1, b As Integer)
    Print a; b
End Sub
```

```basic error=WB2013
Sub Scale(Optional n As Integer)
    Print n
End Sub
```

```basic error=WB2001
Dim k As Integer = 2
Sub Scale(Optional n As Integer = k)
    Print n
End Sub
```

```basic error=WB2016
Static n As Integer
```

```basic runtime-error=6
Option Checked On
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print Twice(2000000000)
```

## Summary

- A `Sub` is called as a statement, and a `Function` is called inside an expression and gives back a value.
- A `Function` gives its value with `Return` or by assigning to its own name.
- `ByVal` passes a copy. `ByRef` copies the value in and copies the final value back, so the argument must have the same type.
- An argument that is an expression gets a temporary and nothing is copied back. Array parameters share storage unless marked `ByVal`.
- `Optional` parameters come last and need constant defaults. Named arguments use `:=` and may come in any order.
- A local declared with `Dim` hides a global of the same name. `Static` locals keep their value between calls.
- A recursive procedure needs a stopping case. Too deep a recursion is runtime error 28.

## Exercises

1. Write a `Sub` named `Swap` with two `ByRef Integer` parameters, call it with two variables, and print both.
2. Write a `Function` named `Max` that returns the larger of two `Integer` values, and print `Max(3, 9)`.
3. Write a `Function` named `Power` with an `Optional` exponent whose default is 2, and print `Power(3)` and `Power(2, 5)`.
4. Write a recursive `Function` named `Fib` that returns the Fibonacci number for its argument, with `Fib(0)` equal to 0 and
   `Fib(1)` equal to 1, and print `Fib(10)`.
5. Write a `Sub` with a `Static` counter that prints `call` and the number of calls so far, and call it three times.

## Solutions

### Exercise 1

```basic title="Swap with ByRef"
Sub Swap(ByRef a As Integer, ByRef b As Integer)
    Dim t As Integer = a
    a = b
    b = t
End Sub
Dim p As Integer = 1
Dim q As Integer = 2
Swap p, q
Print p; q
```
```output
 2 1
```

### Exercise 2

```basic title="Max of two values"
Function Max(a As Integer, b As Integer) As Integer
    If a > b Then Return a
    Return b
End Function
Print Max(3, 9)
```
```output
 9
```

### Exercise 3

```basic title="Power with an optional exponent"
Function Power(base As Integer, Optional exp As Integer = 2) As Double
    Return base ^ exp
End Function
Print Power(3)
Print Power(2, 5)
```
```output
 9
 32
```

The `^` operator gives a `Double`, so the function's result is a `Double` and prints in the same way.

### Exercise 4

```basic title="Fibonacci by recursion"
Function Fib(n As Integer) As Integer
    If n <= 1 Then Return n
    Return Fib(n - 1) + Fib(n - 2)
End Function
Print Fib(10)
```
```output
 55
```

### Exercise 5

```basic title="A static call counter"
Sub Count()
    Static calls As Integer
    calls += 1
    Print "call"; calls
End Sub
Count
Count
Count
```
```output
call 1
call 2
call 3
```
