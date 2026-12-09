' exc_rtlib_uncaught: an uncaught runtime-library error keeps its number and line after Finally ran
' expect-error: 5 @ 8
Sub Show(word As String, start As Integer)
    Try
        Print "show " & start
        Dim part As String
        part = Left(word, 2)
        part = Mid(word, start)
        Print part
    Finally
        Print "tidy " & start
    End Try
End Sub
Show("hello", 2)
Show("hello", 0)
Print "never"
