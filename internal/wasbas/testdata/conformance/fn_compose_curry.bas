' fn_compose_curry: functions that take and return functions: composition, currying, a pipeline array and a function-typed field
Function Compose(f As Function(Integer) As Integer, g As Function(Integer) As Integer) As Function(Integer) As Integer
    Return Function(x) g(f(x))
End Function
Function Adder(a As Integer) As Function(Integer) As Integer
    Return Function(y) y + a
End Function
Function Twice(h As Function(Integer) As Integer) As Function(Integer) As Integer
    Return Compose(h, h)
End Function
Function Digits(a As Integer) As Function(Integer) As Function(Integer) As Integer
    Return Function(b) Function(c As Integer) a * 100 + b * 10 + c
End Function
Class Scorer
    Public Rule As Function(Integer) As Integer
    Function Score(n As Integer) As Integer
        Dim r As Function(Integer) As Integer = Rule
        If r Is Nothing Then Return n
        Return r(n)
    End Function
End Class
Dim inc As Function(Integer) As Integer = Adder(1)
Dim dbl As Function(Integer) As Integer = Function(v) v * 2
Dim first As Function(Integer) As Integer = Compose(inc, dbl)
Dim second As Function(Integer) As Integer = Compose(dbl, inc)
Dim nine As Function(Integer) As Integer = Twice(Adder(9))
Print first(6) & " " & second(6) & " " & nine(0)
Dim seven As Function(Integer) As Function(Integer) As Integer = Digits(7)
Dim sevenFour As Function(Integer) As Integer = seven(4)
Dim sevenFive As Function(Integer) As Integer = seven(5)
Print sevenFour(2) & " " & sevenFour(9) & " " & sevenFive(0)
Dim steps() As Function(Integer) As Integer = {inc, dbl, Adder(-4), Function(w) w \ 2}
Dim num As Integer = 6
Dim trace As String = "pipeline " & num
For Each st As Function(Integer) As Integer In steps
    num = st(num)
    trace &= " " & num
Next
Print trace & " (" & (UBound(steps) + 1) & " steps)"
Dim folded As Function(Integer) As Integer = steps(0)
Dim i As Integer
For i = 1 To UBound(steps)
    folded = Compose(folded, steps(i))
Next
Print "folded " & folded(6) & " " & folded(0)
Dim sc As New Scorer()
Print "plain " & sc.Score(9)
sc.Rule = Function(q) q * q
Print "squares " & sc.Score(4)
sc.Rule = inc
Print "plus one " & sc.Score(8)
Print "same rule " & (sc.Rule Is inc) & " " & (sc.Rule Is dbl)
Dim fresh As Function(Integer) As Integer = Adder(1)
Print "fresh " & (fresh Is inc) & " " & fresh(1)
