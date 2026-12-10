'$DIALECT: QB
' qb_onerror_resume: RESUME runs the failing statement again after the handler fixed its cause; ERROR n is trapped too
ON ERROR GOTO Fix
d% = 0
tries% = 0
q% = 100 \ d%
PRINT "q " + LTRIM$(STR$(q%)) + " tries " + LTRIM$(STR$(tries%))
ERROR 42
PRINT "end"
END
Fix:
tries% = tries% + 1
PRINT "fix " + LTRIM$(STR$(ERR))
IF ERR = 42 THEN
    RESUME NEXT
END IF
d% = d% + 2
RESUME
