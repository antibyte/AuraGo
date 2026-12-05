' io_inkey: InKey returns the queued keys one code unit at a time, then ""
' wasbas: keys=ab c
Dim k As String
Dim i As Integer
For i = 1 To 5
    k = InKey
    Print i; "["; k; "]"
Next
Print "[" & InKey$() & "]"
