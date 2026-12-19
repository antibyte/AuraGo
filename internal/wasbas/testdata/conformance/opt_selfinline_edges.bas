' opt_selfinline_edges: a recursive function copied into itself keeps its results, ByRef parameters and the line of an error raised in an inner copy
' expect-error: 11 @ 14
Function Depth(n As Integer) As Integer
    If n <= 0 Then Return 0
    Return 1 + Depth(n - 1)
End Function
Sub Walk(ByRef acc As Integer, a() As Integer, i As Integer)
    If i > UBound(a) Then Exit Sub
    acc = acc + a(i)
    Walk(acc, a, i + 1)
End Sub
Function Inv(n As Integer) As Integer
    If n < 0 Then Return 0
    Return 100 \ n + Inv(n - 1)
End Function
Dim v(6) As Integer
Dim k As Integer
For k = 0 To 6
    v(k) = k * k
Next
Dim total As Integer = 0
Walk(total, v, 0)
Print Depth(0); Depth(1); Depth(5); Depth(9)
Print total
Print Inv(5)
Print "not reached"
