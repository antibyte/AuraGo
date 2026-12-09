' exc_member_kinds: exceptions thrown from a constructor, a property setter, an operator and a Default property
Class RangeFault
    Inherits Exception
    Private top As Integer
    Sub New(t As Integer)
        top = t
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "outside 0.." & top
        End Get
    End Property
End Class
Class Meter
    Private lvl As Integer
    Sub New(start As Integer)
        If start < 0 Then Throw New RangeFault(99)
        lvl = start
    End Sub
    Property Level As Integer
        Get
            Return lvl
        End Get
        Set(value As Integer)
            If value > 99 Then Throw New RangeFault(99)
            lvl = value
        End Set
    End Property
    Operator +(m As Meter, n As Integer) As Meter
        Dim r As New Meter(0)
        r.Level = m.Level + n
        Return r
    End Operator
End Class
Class Slots(Of T)
    Private cells() As T
    Sub New(n As Integer)
        ReDim cells(n - 1)
    End Sub
    Default Property Item(i As Integer) As T
        Get
            If i < 0 OrElse i > UBound(cells) Then Throw New RangeFault(UBound(cells))
            Return cells(i)
        End Get
        Set(value As T)
            cells(i) = value
        End Set
    End Property
End Class
Dim mt As New Meter(5)
Dim total As Meter
Try
    mt.Level = 150
Catch f1 As RangeFault
    Print "set: " & f1.Message & " level " & mt.Level
End Try
mt.Level = 7
Try
    total = mt + 100
Catch f2 As Exception
    Print "operator: " & f2.Message & " still " & mt.Level & " " & (total Is Nothing)
End Try
Try
    total = New Meter(-1)
Catch f3 As RangeFault
    Print "ctor: " & f3.Message & " " & (total Is Nothing)
End Try
Dim sl As New Slots(Of Integer)(2)
sl(0) = 10
Try
    Print sl(2)
Catch f4 As RangeFault
    Print "item: " & f4.Message & " now " & sl(0)
End Try
Try
    sl(5) = 1
Catch f5 As RuntimeError
    Print "item set: " & f5.Number & " err " & Err.Number & " " & Err.Description
End Try
