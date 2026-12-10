' opt_strbuild_len: a loop that reads Len(s) is not turned into a string builder and stays correct
Function Digits(n As Integer) As String
    Dim s As String = ""
    Dim i As Integer
    For i = 1 To n
        s = s + Chr$(48 + Len(s) Mod 10)
    Next
    Return s
End Function

Print Digits(12)
Print Len(Digits(25))
