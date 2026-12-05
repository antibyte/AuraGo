' err_data_type: reading a quoted DATA string into a numeric variable raises error 13
' expect-error: 13 @ 7
Dim s As String
Dim n As Integer
Read s
Print s
Read n
Data "first", "second"
