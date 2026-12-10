'$DIALECT: QB
' qb_onerror: statement sites, the dispatcher, ERL and the RESUME switch of a program with ON ERROR
ON ERROR GOTO Trap
d% = 0
10 q% = 1 \ d%
PRINT "q " + LTRIM$(STR$(q%))
END
Trap:
PRINT "erl " + LTRIM$(STR$(ERL))
d% = 1
RESUME
