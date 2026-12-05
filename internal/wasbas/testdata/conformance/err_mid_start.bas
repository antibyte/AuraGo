' err_mid_start: Mid with a start below 1 raises error 5
' expect-error: 5 @ 6
Dim s As String = "abc"
Dim p As Integer = 1
Print Mid(s, p)
Print Mid(s, p - 1)
