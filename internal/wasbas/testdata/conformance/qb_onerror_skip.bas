'$DIALECT: QB
' qb_onerror_skip: ON ERROR RESUME NEXT skips failing statements and keeps ERR; ON ERROR GOTO clears it
ON ERROR RESUME NEXT
d% = 0
q% = 7
q% = 1 \ d%
PRINT "q " + LTRIM$(STR$(q%)) + " err " + LTRIM$(STR$(ERR))
DIM w%(1)
w%(5) = 1
PRINT "err " + LTRIM$(STR$(ERR))
ON ERROR GOTO Trap
PRINT "reset " + LTRIM$(STR$(ERR))
ERROR 12
PRINT "end"
END
Trap:
PRINT "trap " + LTRIM$(STR$(ERR))
RESUME NEXT
