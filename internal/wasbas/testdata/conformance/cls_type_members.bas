' cls_type_members: TYPE methods, constructor, property and constant act on the variable itself
Type Counter
    N As Integer
    Const Top = 3
    Sub New(start As Integer)
        N = start
    End Sub
    Sub Inc()
        If N < Top Then N = N + 1
    End Sub
    Function Text() As String
        Return "N=" & N
    End Function
    ReadOnly Property Full As Boolean
        Get
            Return N >= Top
        End Get
    End Property
End Type
Sub Bump(c As Counter)
    c.Inc()
    Print "inside " & c.Text()
End Sub
Dim a As Counter = Counter(1)
a.Inc()
Print a.Text() & " full " & a.Full
Dim b As Counter = a
b.Inc()
b.Inc()
Print a.Text() & " " & b.Text() & " full " & b.Full
Dim arr(2) As Counter
arr(1).Inc()
arr(1).Inc()
Print arr(0).Text() & " " & arr(1).Text() & " top " & Counter.Top
Bump a
Print "after " & a.Text()
