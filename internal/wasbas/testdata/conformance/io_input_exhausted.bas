' io_input_exhausted: asking for a line after the last input line stops the run with input_exhausted
' expect-stop: input_exhausted
Dim s As String
Dim total As Integer
Do
    Print "line"
    Line Input s
    total += CInt(Val(s))
    Print "total"; total
Loop
