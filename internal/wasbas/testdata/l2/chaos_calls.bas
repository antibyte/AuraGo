' chaos_calls: recursion and a call chain that sleeps keep their frames
Function Fib(n As Integer) As Long
    If n < 2 Then
        Return n
    End If
    Sleep 1
    Return Fib(n - 1) + Fib(n - 2)
End Function
Function Tag(s As String, k As Integer) As String
    Dim d As Double = k / 4
    Sleep 0
    Return s & k & ":" & d
End Function
Print Fib(10)
Print Tag("t", 3)
