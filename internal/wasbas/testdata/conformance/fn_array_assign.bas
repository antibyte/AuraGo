' fn_array_assign: whole-array assignment rebinds dynamic arrays; Dim initializers, literals and Nothing
Sub Show(tag As String, xs() As Integer)
    Dim s As String = tag & ":"
    Dim i As Integer
    For i = LBound(xs) To UBound(xs)
        s = s & " " & xs(i)
    Next
    Print s & " (" & (UBound(xs) - LBound(xs) + 1) & ")"
End Sub
Dim a() As Integer = {3, 1, 4}
Dim b() As Integer
Show "a", a
Show "b", b
b = a
b(0) = 30
Show "a", a
a = {1, 5, 9, 2, 6}
Show "a", a
Show "b", b
Dim c = a
c(4) = 60
Show "a", a
a = Nothing
Show "a", a
Show "c", c
Show "lit", {7, 8}
Dim keep() As Integer
Dim i As Integer
For i = 1 To 3
    Dim row() As Integer = {i, i * i}
    If i = 2 Then keep = row
Next
Show "keep", keep
Dim d() As Double = {1, 2.5}
Print "d " & d(0) & " " & d(1)
