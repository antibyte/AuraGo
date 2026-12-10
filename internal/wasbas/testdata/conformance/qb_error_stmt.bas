'$DIALECT: QB
' qb_error_stmt: ERROR n raises error n
' expect-error: 13 @ 6
PRINT "start"
x% = 2
ERROR 11 + x%
PRINT "never"
