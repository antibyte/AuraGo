' str_empty_ops: string functions applied to the empty string
Dim e As String
Print "[" & UCase(e) & Trim(e) & Left(e, 3) & Right(e, 3) & Mid(e, 1) & "]"
Print InStr(e, "a")
Print Len(Replace(e, "a", "b"))
Print Val(e)
Print e = ""
