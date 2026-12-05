' proc_byref_element: ByRef copy-out works for array elements and TYPE fields
Type Pair
    a As Integer
    b As Integer
End Type
Sub Double2(ByRef x As Integer)
    x *= 2
End Sub
Dim arr(3) As Integer
Dim p As Pair
arr(2) = 21
Double2 arr(2)
Print arr(2)
p.b = 4
Double2 p.b
Print p.a; p.b
