' exc_when_throws: an error inside a When filter replaces the exception and propagates (P4a-14)
Dim calls As Integer
Function Picky(e As Exception) As Boolean
    Dim zero As Integer
    calls += 1
    Return Len(e.Message) \ zero > 0
End Function
Sub Inner(tag As String)
    Try
        Throw New Exception(tag)
    Catch e As Exception When Picky(e)
        Print "never"
    Finally
        Print "inner finally " & tag
    End Try
End Sub
Try
    Inner("one")
Catch e As RuntimeError
    Print "outer: " & e.Number & " " & e.Message & ", calls " & calls
End Try
Dim d As Integer
Dim a(3) As Integer
Try
    Try
        d = 1 \ d
    Catch e As RuntimeError When a(e.Number) > 0
        Print "never"
    Catch e As RuntimeError
        Print "never either"
    End Try
Catch e As RuntimeError
    Print "filter error " & e.Number & ", err " & Err.Number
End Try
