'$DIALECT: QB
' qb_int_option_base: OPTION BASE 1 is the default lower bound of DIM and REDIM
' expect-error: 9 @ 14
OPTION BASE 1
DIM a(3) AS INTEGER
PRINT LBOUND(a); UBOUND(a); "|"
a(1) = 10: a(3) = 30
PRINT a(1) + a(3); "|"
REDIM b(2, 4) AS LONG
PRINT LBOUND(b, 1); LBOUND(b, 2); UBOUND(b, 2); "|"
DIM c(0 TO 2) AS INTEGER
PRINT LBOUND(c); "|"
PRINT "a(0):"
PRINT a(0)
