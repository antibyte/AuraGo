' fn_closure_counter: captured locals and parameters live in one cell shared by the procedure and its lambdas
Dim bump As Sub()
Dim look As Function() As Integer
Sub MakePair(start As Integer, stepBy As Integer)
    Dim n As Integer = start
    bump = Sub() n += stepBy
    look = Function() n
    n = n * 10
End Sub
Function Counter(start As Integer) As Function() As Integer
    Dim n As Integer = start
    Return Function() As Integer
        n += 1
        Return n
    End Function
End Function
Sub Tally()
    Dim total As Integer
    Dim plus As Sub(Integer) = Sub(v) total += v
    plus(3)
    plus(4)
    Print "local total " & total
    total = 100
    plus(1)
    Print "after reset " & total
End Sub
Sub Grow(limit As Integer)
    Dim stretch As Sub() = Sub() limit *= 2
    stretch()
    stretch()
    Print "param " & limit
End Sub
MakePair(2, 5)
Print "look " & look()
bump()
bump()
Print "look " & look()
Dim c1 As Function() As Integer = Counter(10)
Dim c2 As Function() As Integer = Counter(20)
Print c1() & " " & c1() & " " & c2() & " " & c1() & " " & c2()
Tally()
Grow(3)
MakePair(1, 1)
bump()
Print "new pair " & look()
