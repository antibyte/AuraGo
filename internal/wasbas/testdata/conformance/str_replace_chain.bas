' str_replace_chain: chained Replace calls and the length difference they cause
Dim s As String = "one two two three"
Dim t As String = Replace(s, "two", "2")
Print t
Print Len(s) - Len(t)
Print Replace(Replace(t, "one", "1"), "three", "3")
