' Generic interfaces use concrete signatures.
Interface IBox(Of T)
    Function GetValue() As T
End Interface
Class Box
    Implements IBox(Of Integer)
    Public Function GetValue() As Integer
        Return 7
    End Function
End Class
Dim b As New Box
Dim i As IBox(Of Integer) = b
Print i.GetValue()
