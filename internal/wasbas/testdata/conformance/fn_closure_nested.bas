' fn_closure_nested: lambdas inside lambdas forward the cells they need; lambdas return lambdas
Function Adder(a As Integer) As Function(Integer) As Integer
    Return Function(b) a + b
End Function
Function Compose(f As Function(Integer) As Integer, g As Function(Integer) As Integer) As Function(Integer) As Integer
    Return Function(v) g(f(v))
End Function
Function Logger(prefix As String) As Sub(String)
    Dim calls As Integer
    Return Sub(s As String)
        calls += 1
        Print prefix & calls & ": " & s
    End Sub
End Function
Sub Nest()
    Dim base As Integer = 100
    Dim maker As Function(Integer) As Function(Integer) As Integer = Function(m As Integer) As Function(Integer) As Integer
        Dim dbl As Integer = m * 2
        Return Function(v) base + dbl + m + v
    End Function
    Dim f1 As Function(Integer) As Integer = maker(1)
    Dim f2 As Function(Integer) As Integer = maker(5)
    Print "nest " & f1(0) & " " & f2(0)
    base = 1000
    Print "base moved " & f1(3) & " " & f2(3)
End Sub
Dim add5 As Function(Integer) As Integer = Adder(5)
Dim add7 As Function(Integer) As Integer = Adder(7)
Print add5(1) & " " & add7(1) & " " & add5(add7(0))
Dim both As Function(Integer) As Integer = Compose(add5, Function(v) v * 3)
Dim more As Function(Integer) As Integer = Compose(both, add7)
Print "compose " & both(1) & " " & more(0)
Nest()
Dim logA As Sub(String) = Logger("a")
Dim logB As Sub(String) = Logger("b")
logA("x")
logA("y")
logB("z")
