' exc_uncaught_runtime: an uncaught runtime error keeps its number and line after Finally runs
' expect-error: 9 @ 8
Dim slots(3) As Integer
Sub Fill(i As Integer)
    Try
        Print "fill " & i
        slots(i) = i * i
        slots(i + 2) = i
    Finally
        Print "checked " & i
    End Try
End Sub
Fill(1)
Try
    Fill(2)
Catch e As RuntimeError When e.Number = 11
    Print "never"
End Try
Print "never"
