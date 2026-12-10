'$DIALECT: QB
' qb_onerror_resume_next: RESUME NEXT continues with the statement after the failing one, also inside FOR and IF blocks
ON ERROR GOTO Skip
DIM v%(2)
FOR i% = 1 TO 4
    v%(i%) = i% * 10
    PRINT "set " + LTRIM$(STR$(i%))
NEXT i%
IF v%(1) = 10 THEN
    x% = v%(9)
    PRINT "in if"
END IF
PRINT "sum " + LTRIM$(STR$(v%(1) + v%(2)))
END
Skip:
PRINT "skip " + LTRIM$(STR$(ERR))
RESUME NEXT
