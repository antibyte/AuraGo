'$DIALECT: QB
' qb_gosub_return_err: RETURN without a pending GOSUB raises error 3
' expect-error: 3 @ 9
GOSUB Work
PRINT "returned"
PRINT "falling through"
Work:
PRINT "work"
RETURN
