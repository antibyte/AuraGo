'$DIALECT: QB
' qb_error_28_fatal: a constant ERROR 28 is never caught, even with ON ERROR RESUME NEXT
' expect-error: 28 @ 6
ON ERROR RESUME NEXT
PRINT "start"
ERROR 28
PRINT "after 28 ERR="; ERR
