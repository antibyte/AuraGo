'$DIALECT: QB
' qb_onerror_resume_label: RESUME label continues at the label, and the handler runs again for the next error
ON ERROR GOTO Trap
n% = 0
Again:
n% = n% + 1
PRINT "round " + LTRIM$(STR$(n%))
IF n% < 3 THEN
    ERROR 7 + n%
END IF
PRINT "finished"
END
Trap:
PRINT "trap " + LTRIM$(STR$(ERR))
RESUME Again
