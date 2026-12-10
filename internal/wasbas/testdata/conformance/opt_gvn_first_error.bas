' opt_gvn_first_error: of two identical failing array reads in a row, the first one reports error 9 at its line
' expect-error: 9 @ 8
Function Pick(a() As Integer, i As Integer) As Integer
    Dim t As Integer
    t = a(0)
    Print "first"; t
    Dim u As Integer
    u = a(i)
    u = u + a(i)
    Pick = t + u
End Function
Dim vals(2) As Integer
vals(0) = 4
vals(1) = 5
Print Pick(vals, 1)
Print Pick(vals, 7)
