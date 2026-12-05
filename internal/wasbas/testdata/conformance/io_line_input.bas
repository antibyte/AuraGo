' io_line_input: Line Input reads the whole line (commas, quotes, leading spaces); its prompt is printed verbatim
Dim s As String
Line Input "Text: "; s
Print "["; s; "]"
Line Input s
Print Len(s)
