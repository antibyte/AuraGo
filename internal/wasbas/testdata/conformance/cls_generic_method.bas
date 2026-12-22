' Generic methods specialize separately for each argument type.
Class Echoer
    Public Function Echo(Of T)(value As T) As T
        Return value
    End Function
End Class
Dim e As New Echoer
Print e.Echo(42)
Print e.Echo(Of String)("hello")
