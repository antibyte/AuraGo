'$DIALECT: QB
' qb_onerror_call: an error in a SUB without a handler resumes after the CALL; a SUB with its own handler keeps it local
ON ERROR GOTO Trap
CALL Plain(0)
PRINT "after plain"
CALL Guarded(0)
PRINT "after guarded"
CALL Plain(2)
PRINT "end"
END
Trap:
PRINT "main trap " + LTRIM$(STR$(ERR))
RESUME NEXT

SUB Plain (n%)
    PRINT "plain in"
    r% = 10 \ n%
    PRINT "plain out " + LTRIM$(STR$(r%))
END SUB

SUB Guarded (n%)
    ON ERROR GOTO Inner
    PRINT "guarded in"
    r% = 10 \ n%
    PRINT "guarded out"
    EXIT SUB
Inner:
    PRINT "inner trap " + LTRIM$(STR$(ERR))
    RESUME NEXT
END SUB
