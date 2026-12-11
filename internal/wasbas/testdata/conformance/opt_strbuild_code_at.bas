' opt_strbuild_code_at: Asc(Mid$(s, k, 1)) reads one code unit without a new string; k = Len(s) + 1 raises 5 at its line
' expect-error: 5 @ 7
Function Codes(s As String, upTo As Integer) As Long
    Dim total As Long = 0
    Dim k As Integer
    For k = 1 To upTo
        total = total * 7 + Asc(Mid$(s, k, 1))
    Next
    Return total
End Function

Print Codes("AB", 2)
Print Codes("Hi!", 3)
Print Codes("xyz", 4)
