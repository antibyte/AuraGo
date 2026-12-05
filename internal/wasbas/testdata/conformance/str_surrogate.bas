' str_surrogate: a character outside the BMP takes two UTF-16 code units
Dim s As String = "a😀b"
Print Len(s)
Print Asc(Mid(s, 2, 1))
Print Asc(Mid(s, 3, 1))
Print Mid(s, 2, 2)
Print Chr(55357) & Chr(56832)
