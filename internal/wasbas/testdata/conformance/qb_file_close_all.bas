'$DIALECT: QB
' qb_file_close_all: CLOSE with numbers closes those files, CLOSE alone closes the rest; a closed number raises 52
' expect-error: 52 @ 15
OPEN "a.txt" FOR OUTPUT AS #1
OPEN "b.txt" FOR OUTPUT AS #2
OPEN "c.txt" FOR OUTPUT AS #3
PRINT #1, "A": PRINT #2, "B": PRINT #3, "C"
CLOSE #1, 2
PRINT FREEFILE; "free"
CLOSE
CLOSE 9
OPEN "c.txt" FOR INPUT AS #1
LINE INPUT #1, c$
PRINT LOF(1); c$
PRINT #3, "late"
