' chaos_recursion: small recursive functions that run through fuel slices keep their frames, also mutually and with ByRef and String parameters
Function Fib(n As Integer) As Integer
    If n < 2 Then Return n
    Return Fib(n - 1) + Fib(n - 2)
End Function
Function Ev(n As Integer) As Integer
    If n = 0 Then Return 1
    Return Od(n - 1)
End Function
Function Od(n As Integer) As Integer
    If n = 0 Then Return 0
    Return Ev(n - 1)
End Function
Sub Count(ByRef acc As Integer, s As String, n As Integer)
    If n = 0 Then Exit Sub
    acc = acc + Len(s) + n
    Count(acc, s & "x", n - 1)
End Sub
Dim a As Integer = 0
Count(a, "ab", 40)
Print Fib(17)
Print Ev(300); Od(301); Ev(77)
Print a
