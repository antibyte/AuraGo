' exc_fatal_memory: out of memory (error 7) stays fatal inside Try and skips Catch and Finally (P4a-12)
' expect-error: 7 @ 7
Dim n As Integer = 16777217
Dim s As String
Try
    Print "building"
    s = String(n, 65)
    Print "never " & Len(s)
Catch e As Exception
    Print "caught " & e.Message
Finally
    Print "finally"
End Try
