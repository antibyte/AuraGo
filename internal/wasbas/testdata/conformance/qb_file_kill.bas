'$DIALECT: QB
' qb_file_kill: KILL removes a closed file; KILL of an open file raises 55, and a missing file raises 53
ON ERROR GOTO Trap
OPEN "k.txt" FOR OUTPUT AS #1
PRINT #1, "x"
KILL "k.txt"
CLOSE #1
OPEN "K.TXT" FOR INPUT AS #1
PRINT LOF(1); "units"
CLOSE #1
KILL "k.txt"
OPEN "k.txt" FOR INPUT AS #1
KILL "k.txt"
PRINT "done"
END
Trap:
PRINT ERR; "error"
RESUME NEXT
