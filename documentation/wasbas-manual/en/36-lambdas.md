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

## Named procedures and delegates

`Delegate` gives a name to a function signature. `AddressOf` selects the procedure with matching parameter and result types.
The compiler reports an ambiguous overload if several candidates match. A method such as `AddressOf meter.Update`
binds the current object. Assigning another object to `meter` later leaves the binding intact.

```basic title="Give a callback a name"
Delegate Function Transform(n As Integer) As Integer
Function Triple(n As Integer) As Integer
    Return 3 * n
End Function
Function Evaluate(f As Transform, n As Integer) As Integer
    Return f(n)
End Function
Print Evaluate(AddressOf Triple, 5)
Dim op As Transform = Function(n) n + 4
Print op(1)
```

The first line prints `15`. The second prints `5`. Both a named function and a lambda can implement `Transform`.
Use explicitly typed parameters with no `ByRef`, `ParamArray` or optional arguments when declaring a delegate.

## Raising and handling events

Declare an event with its parameters or with a named `Delegate Sub` type. `AddHandler` subscribes one handler.
`RaiseEvent` evaluates its arguments once and calls the handlers in registration order. A handler can subscribe
or unsubscribe during a notification. The change applies to the next notification.

```basic title="Subscribe and unsubscribe"
Event Changed(value As Integer)
Sub ShowValue(value As Integer)
    Print value
End Sub
AddHandler Changed, AddressOf ShowValue
RaiseEvent Changed(42)
RemoveHandler Changed, AddressOf ShowValue
RaiseEvent Changed(99)
```

This prints `42` once. For an instance event, write `AddHandler meter.Changed, AddressOf panel.ShowValue`.
Raise the event inside the declaring class. Each instance has its own subscriptions. `RemoveHandler` removes
the last matching registration and ignores an absent handler. For a lambda, keep the same function value for
removal. Unsubscribe long-lived publishers when the receiving object closes.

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
