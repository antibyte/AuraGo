' opt_gvn_field_call: a field or an array element that a Sub changes between two identical reads is read again
Class Box
    Public V As Integer
End Class
Sub Grow(b As Box)
    b.V = b.V + 300
End Sub
Sub Twofold(a() As Integer, i As Integer)
    a(i) = a(i) * 2
End Sub
Function Twice(b As Box) As Integer
    Dim x As Integer = b.V
    Grow b
    Twice = x + b.V
End Function
Function Again(a() As Integer, i As Integer) As Integer
    Dim x As Integer = a(i)
    Twofold a, i
    Again = x + a(i)
End Function
Dim bx As New Box
bx.V = 5
Print Twice(bx); bx.V
Dim arr(3) As Integer
arr(2) = 7
Print Again(arr, 2); arr(2)
