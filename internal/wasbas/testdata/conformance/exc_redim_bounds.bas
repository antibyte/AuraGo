' exc_redim_bounds: a negative array size raises 9 in ReDim, and a failed ReDim keeps the old array
Sub Make(n As Integer)
    Dim b() As String
    ReDim b(n)
    b(n) = "last"
    Print "made " & UBound(b) & " " & b(n)
End Sub
Dim a() As Integer
Dim want As Integer = -2
Dim m As Integer
ReDim a(3)
a(3) = 33
Try
    ReDim a(want)
    Print "never"
Catch e As RuntimeError
    Print "redim: " & e.Number & " " & e.Message & ", ubound " & UBound(a) & ", a(3) " & a(3)
End Try
ReDim Preserve a(5)
Print "grown: " & UBound(a) & " " & a(3)
For m = 0 To -2 Step -2
    Try
        Make(m)
    Catch e As RuntimeError
        Print "make " & m & ": error " & e.Number
    End Try
Next
