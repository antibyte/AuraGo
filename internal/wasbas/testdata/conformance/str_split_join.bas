' Split and join retain empty fields.
Dim parts() As String = Split("a,,b,", ",")
Print Join(parts, "|")
Print Str(parts.Length)
Print Join(Split("abc", ""), "-")
Print Format(12.5, "F2")
Print Format(42, "D4")
