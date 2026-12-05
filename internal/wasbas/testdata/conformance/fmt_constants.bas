' fmt_constants: the builtin string constants LF, QUOTE, CRLF and TAB
Print "a" & LF & "b"
Print QUOTE & "q" & QUOTE
Print Len(CRLF); Asc(CRLF); Asc(Right(CRLF, 1))
Print Len(TAB); Asc(TAB)
