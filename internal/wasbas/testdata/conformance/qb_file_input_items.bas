'$DIALECT: QB
' qb_file_input_items: INPUT # reads quoted items, items up to a comma or line end, and numbers up to a space
q$ = CHR$(34)
OPEN "items.txt" FOR OUTPUT AS #1
PRINT #1, " 12 , " + q$ + "a, b" + q$ + "  ,  c d  "
PRINT #1, "-3 4.5"
WRITE #1, 7, "x y", -2.5
CLOSE #1
OPEN "items.txt" FOR INPUT AS #1
INPUT #1, n%, a$, b$
PRINT n%; "["; a$; "]["; b$; "]"
INPUT #1, x, y!
PRINT x; y!; "|"
INPUT #1, k&, s$, z#
PRINT k&; "["; s$; "]"; z#; EOF(1); "|"
CLOSE #1
