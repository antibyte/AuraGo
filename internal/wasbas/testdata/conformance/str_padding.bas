' str_padding: right-align numbers with Space and Len
Dim n As Integer
Dim t As String
For n = 1 To 1000 Step 333
    t = Str(n)
    Print Space(6 - Len(t)) & t
Next
