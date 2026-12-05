' proc_mutual_recursion: two functions that call each other; the callee may be declared later
Function IsEven(n As Integer) As Boolean
    If n = 0 Then Return True
    Return IsOdd(n - 1)
End Function
Function IsOdd(n As Integer) As Boolean
    If n = 0 Then Return False
    Return IsEven(n - 1)
End Function
Print IsEven(10); IsOdd(7); IsEven(3)
