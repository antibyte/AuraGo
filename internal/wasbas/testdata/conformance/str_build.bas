' str_build: building a string in a loop with & and a single-line If
Dim s As String
Dim i As Integer
For i = 1 To 5
    s = s & i
    If i < 5 Then s = s & ","
Next
Print s
Print Len(s)
