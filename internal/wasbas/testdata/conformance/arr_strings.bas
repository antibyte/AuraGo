' arr_strings: String array elements start as empty strings
Dim names(3) As String
Dim i As Integer
Dim s As String
names(1) = "Ann"
names(3) = "Cy"
For i = 0 To 3
    s = s & "[" & names(i) & "]"
Next
Print s
Print Len(names(0))
