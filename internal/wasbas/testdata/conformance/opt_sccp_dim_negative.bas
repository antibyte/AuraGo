' opt_sccp_dim_negative: a Dim bound that only sccp proves constant and negative still raises error 9 at the Dim
' expect-error: 9 @ 10
Sub Build(times As Integer)
    Dim n As Integer = 3
    Dim i As Integer
    For i = 1 To times
        If n > 100 Then n = n + 1
    Next
    Print "n"; n
    Dim a(n - 5) As Integer
    Print "never"; UBound(a)
End Sub
Print "start"
Build 2
