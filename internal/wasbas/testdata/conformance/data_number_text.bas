' data_number_text: reading a DATA number into a String gives its source text as written
Dim s As String
Dim d As Double
Dim i As Integer
For i = 1 To 4
    Read s
    Print "["; s; "]"
Next
Restore
Read d
Print d
Data 1.50, -007, +25, 2.5e1
