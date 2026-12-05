' yield_recursive_sleep: recursion with a Sleep at every level resumes each frame correctly
Function Depth(n As Integer) As Integer
    If n = 0 Then Return 0
    Sleep 1
    Dim below As Integer = Depth(n - 1)
    Return below + n
End Function
Print Depth(10)
Print Timer
