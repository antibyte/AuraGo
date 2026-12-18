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
Dim q5 = Thread CallsMethod(5) ' expect: WB2602 @89:10
Dim q6 = Thread LocalObj(6)
' Calls of methods that change their object (threads design section 2.4)
Class Tally
    Public N As Integer
    Public Items(3) As Integer
    Public Inner As Box
    Sub Bump()
        N = N + 1
    End Sub
    Sub Put(i As Integer)
        Items(i) = 1
    End Sub
    Sub Deepen()
        Inner.Bump()
    End Sub
    Function Peek() As Integer
        Return N
    End Function
End Class
Class Shape
    Public Sides As Integer
    Overridable Sub Touch()
    End Sub
End Class
Class Sticky
    Inherits Shape
    Overrides Sub Touch()
        Sides = Sides + 1
    End Sub
End Class
Class Slot
    Private v As Integer
    Public Property Level As Integer
        Get
            Return v
        End Get
        Set(x As Integer)
            v = x
        End Set
    End Property
End Class
Dim gt As New Tally()
Dim gl As New List(Of Integer)()
Dim gs As Shape = New Sticky()
Dim gsl As New Slot()
Dim gc As New Channel(Of Integer)()
Function AddList(n As Integer) As Integer
    gl.Add(n)
    Return n
End Function
Function BumpTally(n As Integer) As Integer
    gt.Bump()
    Return n
End Function
Function PutTally(n As Integer) As Integer
    gt.Put(1)
    Return n
End Function
Function DeepTally(n As Integer) As Integer
    gt.Deepen()
    Return n
End Function
Function ChainTally(n As Integer) As Integer
    gt.Inner.Bump()
    Return n
End Function
Function TouchShape(n As Integer) As Integer
    gs.Touch()
    Return n
End Function
Function SetLevel(n As Integer) As Integer
    gsl.Level = n
    Return n
End Function
Function StaticTally(n As Integer) As Integer
    Static cache As Tally
    cache.Bump()
    Return n
End Function
Function PeekTally(n As Integer) As Integer
    Return gt.Peek() + n
End Function
Function UseChannel(n As Integer) As Integer
    gc.Send(n)
    If gc.Available Then n = n + 1
    Return n
End Function
Function OwnObjects(n As Integer) As Integer
    Dim l As New List(Of Integer)()
    l.Add(n)
    Dim t As New Tally()
    t.Bump()
    Return l.Count + t.N
End Function
Function ParamObject(t As Tally) As Integer
    t.Bump()
    Return t.N
End Function
Dim m1 = Thread AddList(1) ' expect: WB2602 @188:10
Dim m2 = Thread BumpTally(2) ' expect: WB2602 @189:10
Dim m3 = Thread PutTally(3) ' expect: WB2602 @190:10
Dim m4 = Thread DeepTally(4) ' expect: WB2602 @191:10
Dim m5 = Thread ChainTally(5) ' expect: WB2602 @192:10
Dim m6 = Thread TouchShape(6) ' expect: WB2602 @193:10
Dim m7 = Thread SetLevel(7) ' expect: WB2602 @194:10
Dim m8 = Thread StaticTally(8) ' expect: WB2602 @195:10
Dim m9 = Thread PeekTally(9)
Dim m10 = Thread UseChannel(10)
Dim m11 = Thread OwnObjects(11)
Dim m12 = Thread ParamObject(New Tally())
