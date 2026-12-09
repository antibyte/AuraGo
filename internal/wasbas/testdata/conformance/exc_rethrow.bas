' exc_rethrow: a bare Throw passes the same exception on through Finally, and Throw e keeps it too
Dim trail As String
Sub Inner()
    Throw New Exception("deep")
End Sub
Sub Middle()
    Try
        Inner()
    Catch e As Exception
        trail &= "middle saw " & e.Message & ";"
        Throw
    Finally
        trail &= "middle finally;"
    End Try
End Sub
Dim first As Exception
Try
    Try
        Middle()
    Catch e As Exception
        first = e
        trail &= "outer saw " & e.Message & ";"
        Throw e
    End Try
Catch again As Exception
    trail &= "same " & (again Is first) & ";"
End Try
Print trail
Try
    Dim n As Integer = 0
    Try
        n = 5 \ n
    Catch e As RuntimeError When e.Number = 11
        Throw
    End Try
Catch e As RuntimeError
    Print "rethrown " & e.Number & " " & Err.Description
End Try
