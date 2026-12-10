'$DIALECT: QB
' qb_file_write_quotes: WRITE # quotes strings, puts commas between items and ends the line; LINE INPUT # shows the text
OPEN "w.txt" FOR OUTPUT AS #1
a% = 5: b = -2.5: c$ = "hi, there"
WRITE #1, a%, b, c$
WRITE #1,
WRITE #1, "x", 1 / 4
CLOSE #1
OPEN "w.txt" FOR INPUT AS #1
WHILE NOT EOF(1)
    LINE INPUT #1, l$
    PRINT "<"; l$; ">"
WEND
CLOSE #1
