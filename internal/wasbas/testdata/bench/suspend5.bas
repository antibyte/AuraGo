' suspend5: Sleep 0 at call depth 5 (main, D1 ... D5), 20,000 times; prints 20000
' The n < 0 branch never runs: it puts D1 ... D5 on one call cycle, so inlining keeps the depth.
Function D1(n As Integer) As Integer
    Return D2(n)
End Function

Function D2(n As Integer) As Integer
    Return D3(n)
End Function

Function D3(n As Integer) As Integer
    Return D4(n)
End Function

Function D4(n As Integer) As Integer
    Return D5(n)
End Function

Function D5(n As Integer) As Integer
    If n < 0 Then Return D1(n + 1)
    Dim k As Integer
    Dim count As Integer = 0
    For k = 1 To 20000
        Sleep 0
        count += 1
    Next
    Return count + n
End Function

Print D1(0)
