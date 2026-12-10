'$DIALECT: QB
' opt_promote_onerror: module counters only the main code uses keep their values through ON ERROR GOTO, RESUME NEXT and RESUME
DEFINT A-Z
ON ERROR GOTO Trap
FOR i = 1 TO 3
    n = n + 1
    q = 6 \ (i - 2)
    n = n + 10
NEXT
PRINT n; hits; q; "|"
again = 1
r = 12 \ d
PRINT r; d; hits; "|"
END
Trap:
hits = hits + 1
IF again THEN
    d = 4
    RESUME
END IF
n = n + 100
RESUME NEXT
