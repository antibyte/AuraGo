'$DIALECT: QB
' qb_int_compare: comparisons give INTEGER -1 or 0, which mix with arithmetic and NOT
a = 5: b = 3
PRINT a > b; a < b; "|"
c% = (a > b) * 2
PRINT c%; (a = 5) + (b = 3); "|"
IF a > b THEN PRINT "yes"
t% = NOT (a > b)
PRINT t%; NOT 0; "|"
