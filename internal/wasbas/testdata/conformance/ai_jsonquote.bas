' JsonQuote escapes the quote, the backslash and every control character; the prelude builds the AI options with it.
Dim i As Integer
Dim q As String
Dim bad As Integer
For i = 0 To 31
    q = JsonQuote(Chr(i))
    Print i & " " & q
    If JsonGet("[" & q & "]", "/0") <> Chr(i) Then bad = bad + 1
Next
Dim s As String = "a""b\c" & "/"
q = JsonQuote(s)
Print q
Print "round trip bad " & bad & " " & (JsonGet("[" & q & "]", "/0") = s)
Print JsonQuote("x" & Chr(0) & "y")
