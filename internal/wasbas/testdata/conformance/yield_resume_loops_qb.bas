'$DIALECT: QB
' yield_resume_loops_qb: DEFINT loops that SLEEP and GOSUB keep their counters and sums across resumes; a SUB whose two loops share a GOSUB target stays right too
DEFINT A-Z
total = 0
FOR i = 1 TO 2
    FOR j = 1 TO 3
        SLEEP 1
        GOSUB AddIt
    NEXT j
    PRINT i; total; "|"
NEXT i
CALL Shared2(5)
PRINT "done"; total
END

AddIt:
total = total + i * 10 + j
RETURN

SUB Shared2 (n)
    s = 0
    FOR k = 1 TO 2
        SLEEP 1
        GOSUB Bump
    NEXT k
    DO WHILE s < n
        SLEEP 1
        GOSUB Bump
    LOOP
    PRINT "shared"; s
    EXIT SUB
Bump:
    s = s + 1
    RETURN
END SUB
