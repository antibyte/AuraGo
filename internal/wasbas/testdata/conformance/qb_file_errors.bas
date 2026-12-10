'$DIALECT: QB
' qb_file_errors: 52 for a number not open or out of range, 55 in use, 54 wrong direction, 64 bad name, 62 past the end
' expect-error: 62 @ 18
ON ERROR GOTO Trap
PRINT #3, "x"
OPEN "e.txt" FOR OUTPUT AS #256
OPEN "e.txt" FOR OUTPUT AS #1
OPEN "f.txt" FOR OUTPUT AS #1
PRINT EOF(1); "eof"
OPEN "my file.txt" FOR OUTPUT AS #2
OPEN "e.txt" FOR INPUT AS #2
CLOSE #1
OPEN "e.txt" FOR INPUT AS #2
PRINT #2, "no"
PRINT LOF(9); "lof"
PRINT "trapped"
ON ERROR GOTO 0
LINE INPUT #2, l$
PRINT "not reached"
END
Trap:
PRINT ERR; "error"
RESUME NEXT
