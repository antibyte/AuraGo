' str_len: Len counts UTF-16 code units; an unassigned String is empty
Dim s As String
Print Len("")
Print Len("abc")
Print Len("äöü")
Print Len("a" & "bc" & "def")
Print Len(s)
