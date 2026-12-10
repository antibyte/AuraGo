'$DIALECT: QB
' qb_onerror_goto: ON ERROR GOTO sends a runtime error to the handler label, where ERR holds its number
PRINT "err " + LTRIM$(STR$(ERR))
ON ERROR GOTO Trap
DIM a%(3)
i% = 5
PRINT "start"
a%(i%) = 1
PRINT "never"
END
Trap:
PRINT "trapped " + LTRIM$(STR$(ERR))
PRINT "done"
END
