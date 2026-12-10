'$DIALECT: QB
' qb_data_raw_err: reading unquoted text into a number raises error 13
' expect-error: 13 @ 7
DATA 5, five
READ n
PRINT n; "|"
READ m
PRINT "never"
