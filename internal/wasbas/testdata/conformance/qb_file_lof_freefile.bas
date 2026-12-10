'$DIALECT: QB
' qb_file_lof_freefile: FREEFILE gives the lowest free number; LOF counts UTF-16 units, also while a file is written
f% = FREEFILE
PRINT f%; "free"
OPEN "a.txt" FOR OUTPUT AS f%
PRINT #f%, "abc"
PRINT LOF(f%); FREEFILE; "lof free"
OPEN "b.txt" FOR APPEND AS #2
PRINT FREEFILE; "free"
CLOSE #1
PRINT FREEFILE; "free"
OPEN "a.txt" FOR APPEND AS #1
PRINT #1, "de"
PRINT LOF(1); LOF(2); "lof"
CLOSE
OPEN "a.txt" FOR INPUT AS #3
PRINT LOF(3); EOF(3); "lof eof"
