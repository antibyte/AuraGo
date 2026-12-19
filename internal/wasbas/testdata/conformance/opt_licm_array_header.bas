' opt_licm_array_header: header loads of arrays that a loop or a callee changes, a Sub run before Dim, and array results in Try
' expect-error: 9 @ 28
Option Checked On
Dim g() As Integer
Dim total As Integer
Sub Grow(n As Integer)
    ReDim Preserve g(n)
    g(n) = n
End Sub
Sub Touch(a() As Integer)
    Dim i As Integer
    For i = 0 To 3
        total += a(0)
        Grow(i + 5)
    Next
End Sub
Function Make(n As Integer) As Integer()
    Dim r(n) As Integer
    Dim i As Integer
    For i = 0 To n
        r(i) = i * i
    Next
    Return r
End Function
Sub Accum(a() As Integer, n As Integer)
    Dim i As Integer
    For i = 0 To n
        total += a(i)
    Next
End Sub
ReDim g(4)
g(0) = 3
Touch g
Print total; UBound(g)
Dim b() As Integer
Try
    b = Make(4)
    Accum b, 4
    Print total
    Accum b, 5
Catch e As RuntimeError
    Print "caught " & e.Number & " "; UBound(b)
End Try
Dim c() As Integer
Accum c, 0
Print "never"
