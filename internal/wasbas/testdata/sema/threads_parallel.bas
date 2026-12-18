' threads_parallel: the Parallel For rules WB2606-WB2609 (threads design section 2.3)
Dim a(9) As Integer
Dim m(9, 3) As Integer
Dim g As Integer
Dim s As Long
Dim i As Integer
Dim d As Double
Dim k As Integer
Parallel For i = 0 To 9
    If i = 5 Then Exit For ' expect: WB2606 @10:19
Next
Parallel For i = 0 To 9
    g = i ' expect: WB2607 @13:5
Next
Parallel For d = 0 To 9 ' expect: WB2608 @15:1
    s += 1
Next
Parallel For i = 1 To 9
    a(i) = a(i - 1) ' expect: WB2609 @19:12
Next
Parallel For i = 0 To 9
    Dim f = Function(x As Integer) x + i ' expect: WB2606 @22:13
Next
Parallel For i = 0 To 9
    Dim t As Integer = i * 2
    For k = 0 To 3
        m(i, k) = t + k + UBound(m, 2)
    Next
    s += t
Next
Parallel For i = 0 To 9
    s += i ' expect: WB2607 @32:5
    Print s
Next
Sub Bump(ByRef n As Integer)
    n += 1
End Sub
Dim ga(9) As Integer
Function ReadsGa(n As Integer) As Integer
    Return ga(n) ' expect: WB2609 @40:12
End Function
Sub Gaps()
    Dim r As Integer
    Dim c As Integer
    Dim x As Integer
    Dim ba(9) As Integer
    Parallel For x = 0 To 9
        r += 1 ' expect: WB2607 @48:9
        Bump r ' expect: WB2607 @49:9
    Next
    Parallel For x = 0 To 9
        Bump c ' expect: WB2607 @52:9
    Next
    Parallel For x = 0 To 9
        Bump ba(x) ' expect: WB2609 @55:14
    Next
    Parallel For x = 0 To 9
        ga(x) = ReadsGa(0)
    Next
End Sub
Class Fld
    Public count As Integer
    Public rows(9) As Integer
    Public Shared total As Integer
    Sub Run()
        Static st As Integer
        Dim x As Integer
        Parallel For x = 0 To 9
            count += 1 ' expect: WB2607 @69:13
        Next
        Parallel For x = 0 To 9
            Me.count += 1 ' expect: WB2607 @72:13
        Next
        Parallel For x = 0 To 9
            rows(x) = 1 ' expect: WB2607 @75:13
        Next
        Parallel For x = 0 To 9
            total += 1 ' expect: WB2607 @78:13
        Next
        Parallel For x = 0 To 9
            st += 1 ' expect: WB2607 @81:13
        Next
    End Sub
End Class
' Calls that change an outer object, integer reductions and stale reads of owned variables
Class Hoard
    Public Count As Integer
    Public Inner As Hoard
    Sub Bump()
        Count += 1
    End Sub
End Class
Class Gauge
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
Dim results As New List(Of Integer)()
Dim hoard As New Hoard()
Dim gauge As New Gauge()
Dim chn As New Channel(Of Integer)()
Dim dsum As Double
Dim isum As Integer
Dim unrelated As Integer
Function AddResult(n As Integer) As Integer
    results.Add(n)
    Return n
End Function
Function ReadUnrelated() As Integer
    Return unrelated
End Function
Parallel For i = 1 To 100
    results.Add(i * i) ' expect: WB2607 @119:5
Next
Parallel For i = 1 To 100
    hoard.Bump() ' expect: WB2607 @122:5
Next
Parallel For i = 1 To 100
    hoard.Inner.Bump() ' expect: WB2607 @125:5
Next
Parallel For i = 1 To 100
    gauge.Level = i ' expect: WB2607 @128:5
Next
Parallel For i = 1 To 100
    Dim own As New List(Of Integer)()
    own.Add(i)
    Dim h As New Hoard()
    h.Bump()
    chn.Send(i)
Next
Parallel For i = 1 To 100 ' expect: WB2602 @137:1
    Dim t = AddResult(i)
Next
Parallel For i = 1 To 100
    Dim t = ReadUnrelated()
Next
Parallel For i = 1 To 100
    dsum += i * 0.5
    isum += i
Next
Parallel For i = 1 To 100
    isum -= 0.5 ' expect: WB2607 @148:5
Next
Parallel For i = 1 To 100
    isum = isum + i / 2 ' expect: WB2607 @151:5
Next
Dim lv As Integer
Dim rs As Integer
Dim kk As Integer
Function ShowLv() As Integer
    Return lv
End Function
Function ShowRs() As Integer
    Return rs
End Function
Function ShowKk() As Integer
    Return kk
End Function
Parallel For lv = 1 To 3 ' expect: WB2607 @165:14
    Dim t = ShowLv()
Next
Parallel For i = 1 To 3
    rs += 1 ' expect: WB2607 @169:5
    Dim t = ShowRs()
Next
Parallel For i = 1 To 3
    For kk = 0 To 1 ' expect: WB2607 @173:5
        Dim t = ShowKk()
    Next
Next
