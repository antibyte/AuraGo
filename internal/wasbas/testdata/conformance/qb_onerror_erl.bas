'$DIALECT: QB
' qb_onerror_erl: ERL is the last line number at or before the failing statement, or 0 without one
ON ERROR GOTO 900
d% = 0
q% = 1 \ d%
10 PRINT "ten"
20 q% = 2 \ d%
PRINT "unnumbered"
q% = 3 \ d%
30 IF d% = 0 THEN
    q% = 4 \ d%
END IF
PRINT "end"
END
900 PRINT "err " + LTRIM$(STR$(ERR)) + " erl " + LTRIM$(STR$(ERL))
RESUME NEXT
