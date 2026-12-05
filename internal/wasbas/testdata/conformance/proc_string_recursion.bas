' proc_string_recursion: recursive functions on strings
Function Rev(s As String) As String
    If Len(s) <= 1 Then Return s
    Return Rev(Mid(s, 2)) & Left(s, 1)
End Function
Function Pal(s As String) As Boolean
    Return s = Rev(s)
End Function
Print Rev("recursion")
Print Pal("level"); Pal("levels")
