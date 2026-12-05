' err_data_end: reading past the last DATA item raises error 4
' expect-error: 4 @ 7
Dim n As Integer
Dim i As Integer
For i = 1 To 3
    Print "reading"; i
    Read n
Next
Data 1, 2
