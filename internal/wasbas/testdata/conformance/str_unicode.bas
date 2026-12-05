' str_unicode: non-ASCII text is held as UTF-16 code units and printed as UTF-8
Dim s As String = "Grüße, 世界"
Print s
Print Len(s)
Print Mid(s, 8, 2)
Print Asc(Mid(s, 8, 1))
Print InStr(s, "世")
