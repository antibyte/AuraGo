'$DIALECT: QB
' qb_int_overflow: INTEGER arithmetic is checked in QB programs; 32767 + 1 raises error 6
' expect-error: 6 @ 7
a% = 32766
a% = a% + 1
PRINT a%; "|"
a% = a% + 1
PRINT "never"
