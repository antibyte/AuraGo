'$DIALECT: QB
' qb_on_range_err: ON with an index above 255 raises error 5; 255 falls through
' expect-error: 5 @ 7
n = 255
ON n GOTO Here
PRINT "255 falls through"
ON n + 1 GOTO Here
Here:
PRINT "never"
