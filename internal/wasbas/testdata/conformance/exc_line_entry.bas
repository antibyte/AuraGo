' exc_line_entry: RuntimeError.Line and .File give the entry file and line of the statement that raised the caught error
Dim a(2) As Integer
Dim i As Integer
Sub Poke(k As Integer)
    a(k) = k
End Sub
Try
    i = 5
    a(i) = 1
Catch e As RuntimeError
    Print e.Number & " at " & e.File & ":" & e.Line
End Try
Try
    Poke(7)
Catch e As RuntimeError
    Print e.Number & " in Poke at " & e.File & ":" & e.Line
End Try
Try
    Throw New RuntimeError(5)
Catch e As RuntimeError
    Print e.Number & " thrown at " & e.File & ":" & e.Line
End Try
Print "done"
