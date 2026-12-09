' cls_virtual_byref: dispatched methods with ByRef parameters and loops copy their results back
Class Counter
    Overridable Sub Bump(ByRef n As Integer, times As Integer)
        n = n + times
    End Sub
    Overridable Function Walk(ByRef total As Integer, upTo As Integer) As String
        Dim i As Integer
        For i = 1 To upTo
            total = total + i
        Next
        Return "walk"
    End Function
End Class
Class Doubler
    Inherits Counter
    Overrides Sub Bump(ByRef n As Integer, times As Integer)
        Dim i As Integer
        For i = 1 To times
            n = n * 2
        Next
    End Sub
    Overrides Function Walk(ByRef total As Integer, upTo As Integer) As String
        Dim r As String = MyBase.Walk(total, upTo)
        total = total * 10
        Return r & "x10"
    End Function
End Class
Sub Exercise(c As Counter, tag As String)
    Dim v As Integer = 1
    c.Bump v, 3
    Dim s As Integer = 0
    Dim w As String = c.Walk(s, 4)
    Print tag & ": v=" & v & " s=" & s & " " & w
End Sub
Exercise New Counter(), "counter"
Exercise New Doubler(), "doubler"
