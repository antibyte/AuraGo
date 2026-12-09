' exc_uncaught_custom: an exception nobody catches stops with error 1000 at its Throw after Finally ran
' expect-error: 1000 @ 8
Sub Launch(code As Integer)
    Try
        Print "countdown " & code
        If code > 2 Then
            Print "abort"
            Throw New Exception("launch aborted")
        End If
    Finally
        Print "pad cleared"
    End Try
End Sub
Launch(1)
Launch(3)
Print "never"
