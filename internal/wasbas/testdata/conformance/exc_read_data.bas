' exc_read_data: Read raises 13 for a string item and 4 past the end, and both are catchable
Dim n As Integer
Dim s As String
Dim k As Integer
For k = 1 To 4
    Try
        Read n
        Print "number " & n
    Catch e As RuntimeError When e.Number = 13
        Read s
        Print "text " & s & " (error " & e.Number & ")"
    Catch e As RuntimeError
        Print "error " & e.Number & ": " & e.Message
    End Try
Next
Restore
Read n
Print "again " & n
Data 7, "seven", 8
