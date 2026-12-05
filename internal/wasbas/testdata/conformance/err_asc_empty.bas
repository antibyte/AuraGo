' err_asc_empty: Asc of an empty string raises error 5
' expect-error: 5 @ 5
Dim s As String = "x"
Print Asc(s)
Print Asc(Mid(s, 2))
