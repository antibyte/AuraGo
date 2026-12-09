' fn_lambda_basic: single-line Function and Sub lambdas, target typing and calls through function values
Function Apply(op As Function(Integer) As Integer, v As Integer) As Integer
    Return op(v)
End Function
Sub Twice(act As Sub(String), s As String)
    act(s)
    act(s & "!")
End Sub
Function Doubler() As Function(Integer) As Integer
    Return Function(n) n * 2
End Function
Dim inc As Function(Integer) As Integer = Function(n As Integer) n + 1
Dim sq As Function(Integer) As Integer = Function(n) n * n
Dim shout As Sub(String) = Sub(s) Print "<" & s & ">"
Print inc(4) & " " & sq(5) & " " & inc(sq(3))
Print Apply(inc, 10) & " " & Apply(sq, 7) & " " & Apply(Function(n) n - 100, 1)
Twice(shout, "hi")
Dim d As Function(Integer) As Integer = Doubler()
Print "doubled " & d(21) & " " & Apply(Doubler(), 8)
Dim half As Function(Double) As Double = Function(x) x / 2
Print half(5) & " " & half(0.5)
Dim greet As Function(String, Integer) As String = Function(who As String, k As Integer) who & "#" & k
Print greet("ann", 3)
Dim later As Sub()
Print "set " & (later IsNot Nothing)
later = Sub() Print "now set"
later()
Print "set " & (later IsNot Nothing)
