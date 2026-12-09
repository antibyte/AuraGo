' exc_throw_nothing: Throw of Nothing raises 91, and Err reads 0 and "" before any Catch
Function Maybe(n As Integer) As Exception
    If n > 0 Then Return New Exception("real " & n)
    Return Nothing
End Function
Print "before: " & Err.Number & " [" & Err.Description & "]"
Dim k As Integer
For k = 1 To 0 Step -1
    Try
        Throw Maybe(k)
    Catch e As RuntimeError
        Print k & ": runtime " & e.Number & " " & e.Message
    Catch e As Exception
        Print k & ": " & e.Message
    End Try
Next
Print "after: " & Err.Number & " [" & Err.Description & "]"
