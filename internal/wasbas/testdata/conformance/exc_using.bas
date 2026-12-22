' Dispose on completion, return, loop exit and exception.
Class Resource
    Public label As String
    Public Sub Dispose()
        Print "closed "; label
    End Sub
End Class
Function Work() As Integer
    Using first As New Resource(), second As New Resource()
        first.label = "outer"
        second.label = "inner"
        Return 42
    End Using
End Function
Print Work()
Dim existing As New Resource()
existing.label = "done"
Using existing
    Print "active"
End Using
Dim i As Integer
For i = 1 To 2
    Using handle As New Resource()
        handle.label = "exit"
        Exit For
    End Using
Next
Try
    Using handle As New Resource()
        handle.label = "error"
        Dim zero As Integer = 0
        Print 8 \ zero
    End Using
Catch
    Print "caught"
End Try
