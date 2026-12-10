' opt_inline_byref: an inlined Function with ByRef params returns a tuple; copy-in and copy-out stay exact
Function Bump(ByRef a As Integer, ByRef b As Integer, d As Integer) As Integer
    a = a + d
    b = b - d
    Bump = a * b
End Function

Dim x As Integer = 1
Dim y As Integer = 10
Dim p As Integer
Dim i As Integer
For i = 1 To 3
    p = Bump(x, y, i)
    Print x
    Print y
    Print p
Next
