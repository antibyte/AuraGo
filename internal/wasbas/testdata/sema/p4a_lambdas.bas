' p4a_lambdas: lambdas, function types, closure calls and captures (Part C, task C2)
Dim twice As Function(Integer) As Integer = Function(x) x * 2
Dim greet As Sub(String) = Sub(s) Print s
Dim add = Function(a As Integer, b As Integer) a + b
Print twice(21); add(1, 2)
greet("hi")
greet "ho"
Dim bad = Function(x) x * 2 ' expect: WB2217 @8:20
Sub Apply(ByRef n As Integer, ByVal m As Integer)
    Dim f As Function(Integer) As Integer = Function(k) k + n ' expect: WB2218 @10:61
    Dim h As Function(Integer) As Integer = Function(k) k + m
    Print f(1); h(2)
End Sub
Function MakeCounter() As Function() As Integer
    Dim count As Integer = 0
    Return Function() As Integer
               count = count + 1
               Return count
           End Function
End Function
Dim tick As Function() As Integer = MakeCounter()
Print tick(); tick()
Class Button
    Public OnClick As Sub(Integer)
    Sub Press()
        OnClick(1)
        Me.OnClick(2)
    End Sub
End Class
Dim b As New Button()
b.OnClick = Sub(n) Print n * 10
b.Press()
b.OnClick(3)
Sub Nest(k As Integer)
    Dim outer As Function(Integer) As Integer = Function(a) twice(a) + k
    Dim run As Sub() = Sub()
                           Dim inner As Function() As Integer = Function() k + 1
                           Print outer(inner())
                       End Sub
    run()
End Sub
Nest 5
Class Clock
    Private ticks As Integer
    Function Ticker() As Function() As Integer
        Return Function() ticks + 1
    End Function
End Class
Try
  Dim lx = Sub() Exit Try ' expect: WB1020 @50:18
Catch e
  Print 1
End Try
