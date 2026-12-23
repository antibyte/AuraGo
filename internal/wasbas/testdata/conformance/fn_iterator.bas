' The consumer stops after two yields and releases the active resource.
Class Resource
    Public Sub Dispose()
        Print "disposed"
    End Sub
End Class
Iterator Function CountUp(limit As Integer) As IEnumerable(Of Integer)
    Using r As New Resource()
        Dim i As Integer
        For i = 1 To limit
            Print "produce"; i
            Yield i
        Next i
    End Using
End Function
Dim seq As IEnumerable(Of Integer) = CountUp(100)
Print "start"
Dim total As Integer = 0
For Each item As Integer In seq
    total += item
    If item = 2 Then Exit For
Next
Print total
