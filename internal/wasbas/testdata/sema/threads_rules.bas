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
Dim w = Thread Deep(2) ' expect: WB2602 @46:9
Dim d = Thread Draws(3) ' expect: WB2603 @47:9
Dim n = Thread Nested(4) ' expect: WB2604 @48:9
Dim f = Thread TakesFn(Function(k) k) ' expect: WB2605 @49:9
Dim h = Thread UsesHook(5) ' expect: WB2605 @50:9
Dim r = Thread Reads(6) ' expect: WB2603 @51:9
Print ok.Result
Data 1
Class Holder
    Public X As Integer
    Public Inner As Box
    Public Property P As Integer
End Class
Dim gh As New Holder()
Function SetX(n As Integer) As Integer
    gh.X = n
    Return n
End Function
Function SetP(n As Integer) As Integer
    gh.P = n
    Return n
End Function
Function SetDeep(n As Integer) As Integer
    gh.Inner.V = n
    Return n
End Function
Function AddX(n As Integer) As Integer
    gh.X += n
    Return n
End Function
Function CallsMethod(n As Integer) As Integer
    gh.Inner.Bump()
    Return n
End Function
Function LocalObj(n As Integer) As Integer
    Dim o As New Holder()
    o.X = n
    Return o.X
End Function
Dim q1 = Thread SetX(1) ' expect: WB2602 @85:10
Dim q2 = Thread SetP(2) ' expect: WB2602 @86:10
Dim q3 = Thread SetDeep(3) ' expect: WB2602 @87:10
Dim q4 = Thread AddX(4) ' expect: WB2602 @88:10
Dim q5 = Thread CallsMethod(5)
Dim q6 = Thread LocalObj(6)
