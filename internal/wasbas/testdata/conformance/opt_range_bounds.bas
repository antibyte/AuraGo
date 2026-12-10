' opt_range_bounds: an off-by-one loop to UBound(a) + 1 over an array parameter still raises 9 at the access
' expect-error: 9 @ 8
Option Checked On
Dim v(1 To 3) As Integer
Sub Show(a() As Integer)
    Dim i As Integer
    For i = LBound(a) To UBound(a) + 1
        Print a(i)
    Next
End Sub
v(1) = 10
v(2) = 20
v(3) = 30
Show v
