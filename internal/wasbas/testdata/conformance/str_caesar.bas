' str_caesar: a Caesar shift with Asc, Chr and Mod
Dim s As String = "Hello"
Dim r As String
Dim i As Integer
Dim c As Integer
For i = 1 To Len(s)
    c = Asc(Mid(s, i, 1))
    If c >= 97 And c <= 122 Then c = (c - 97 + 3) Mod 26 + 97
    If c >= 65 And c <= 90 Then c = (c - 65 + 3) Mod 26 + 65
    r = r & Chr(c)
Next
Print r
