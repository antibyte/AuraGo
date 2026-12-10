'$DIALECT: QB
' chaos_onerror: fuel suspensions inside ON ERROR handlers, retried statements and called SUBs keep the handler state
DIM SHARED trail$
ON ERROR GOTO Fail
FOR i% = 1 TO 4
    CALL Work(i%)
    trail$ = trail$ + "w" + LTRIM$(STR$(i%))
NEXT i%
s& = 0
FOR j% = 1 TO 3000
    s& = s& + j%
NEXT j%
d% = 0
q% = 100 \ d%
PRINT "q " + LTRIM$(STR$(q%)) + " sum " + LTRIM$(STR$(s&))
PRINT trail$
END
Fail:
t& = 0
FOR k% = 1 TO 2000
    t& = t& + k%
NEXT k%
trail$ = trail$ + "e" + LTRIM$(STR$(ERR))
IF ERR = 11 THEN
    d% = 4
    RESUME
END IF
RESUME NEXT

SUB Work (n%)
    ON ERROR GOTO Oops
    a% = 0
    FOR m% = 1 TO 1500
        a% = (a% + m%) MOD 1000
    NEXT m%
    IF n% = 2 THEN
        ERROR 5
    END IF
    IF n% = 3 THEN
        x% = 32767
        x% = x% + n%
    END IF
    trail$ = trail$ + "s" + LTRIM$(STR$(n%))
    EXIT SUB
Oops:
    trail$ = trail$ + "L" + LTRIM$(STR$(ERR))
    IF n% = 3 THEN
        ON ERROR GOTO 0
    END IF
    RESUME NEXT
END SUB
