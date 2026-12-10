'$DIALECT: QB
' qb_onerror_goto0: ON ERROR GOTO 0 inside the handler passes the pending error on, so the program stops with it
' expect-error: 11 @ 7
ON ERROR GOTO Trap
PRINT "start"
d% = 0
q% = 5 \ d%
PRINT "never"
END
Trap:
PRINT "trap " + LTRIM$(STR$(ERR))
ON ERROR GOTO 0
PRINT "never either"
