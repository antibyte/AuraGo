' threads_rules: the thread rules WB2601-WB2605 (threads design section 2.4)
Dim Counter As Integer
Dim Hook As Function(Integer) As Integer
Class Box
    Public V As Integer
    Sub Bump()
        V += 1
    End Sub
End Class
Function Pure(n As Integer) As Integer
    Return n + 1
End Function
Sub Bad(ByRef n As Integer)
    n = 1
End Sub
Function Writes(n As Integer) As Integer
    Counter = n
    Return n
End Function
Function Deep(n As Integer) As Integer
    Return Writes(n) + 1
End Function
Function Draws(n As Integer) As Integer
    Cls
    Return n
End Function
Function Nested(n As Integer) As Integer
    Dim t = Thread Pure(n)
    Return t.Result
End Function
Function TakesFn(f As Function(Integer) As Integer) As Integer
    Return f(1)
End Function
Function UsesHook(n As Integer) As Integer
    Return Hook(n)
End Function
Function Reads(n As Integer) As Integer
    Read n
    Return n
End Function
Dim b As New Box()
Dim ok = Thread Pure(1)
Thread b.Bump() ' expect: WB2601 @43:1
Dim v As Integer
Thread Bad(v) ' expect: WB2601 @45:1
