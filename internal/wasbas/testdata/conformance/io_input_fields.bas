' io_input_fields: one Input reads comma-separated fields; quoted fields keep commas; missing fields are "" or 0
Dim a As String
Dim b As Double
Dim c As String
Dim d As Integer
Input a, b, c, d
Print "["; a; "]"; b; "["; c; "]"; d
Input a, b
Print "["; a; "]"; b
Input c
Print "["; c; "]"
