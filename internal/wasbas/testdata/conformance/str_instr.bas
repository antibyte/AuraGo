' str_instr: InStr finds a substring (1-based), optionally from a start position
Dim s As String = "banana"
Print InStr(s, "an")
Print InStr(s, "x")
Print InStr(3, s, "an")
Print InStr(5, s, "an")
Print InStr(7, s, "a")
Print InStr(2, s, "")
Print InStr(s, "banana")
Print InStr("abc", "abcd")
