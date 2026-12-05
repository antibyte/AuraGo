' str_char_codes: walk a string code unit by code unit
Dim s As String = "AZaz09"
Dim i As Integer
For i = 1 To Len(s)
    Print Asc(Mid(s, i, 1));
Next
Print
