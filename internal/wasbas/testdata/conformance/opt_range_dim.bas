' opt_range_dim: Dim a(n - 1) bounds a loop to n - 1 but not a loop to n; Dim failing for n = 0, -1 and the Integer minimum
' expect-error: 9 @ 9
Option Checked On
Function Fill(n As Integer, upTo As Integer) As Integer
    Dim a(n - 1) As Integer
    Dim i As Integer
    Dim s As Integer = 0
    For i = 0 To upTo
        a(i) = i + 1
    Next
    For i = 0 To n - 1
        s += a(i)
    Next
    Return s
End Function
Function Neg(n As Integer) As Integer
    Dim b(-3 To n) As Integer
    Dim i As Integer
    For i = -3 To n
        b(i) = i
    Next
    Return b(n) + UBound(b)
End Function
Dim n As Integer
For Each n In {4, 0}
    Print Fill(n, n - 1)
Next
Print Neg(2); Neg(-3)
For Each n In {-1, -2147483647 - 1}
    Try
        Print Fill(n, 0)
    Catch e As RuntimeError
        Print n; " dim error "; e.Number
    End Try
Next
Try
    Print Fill(3, 3)
Catch e As RuntimeError
    Print "caught "; e.Number
End Try
Print Fill(2, 2)
