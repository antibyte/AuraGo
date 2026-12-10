'$DIALECT: QB
' qb_implicit_array: an array used without DIM has bounds 0 TO 10 and passes as a(); index 11 raises error 9
' expect-error: 9 @ 10
FOR i% = 0 TO 10
    sq(i%) = i% * i%
NEXT
grid(2, 3) = 5
PRINT sq(10); LBOUND(sq); UBOUND(sq); UBOUND(grid, 2); grid(2, 3); "|"
Fill sq()
PRINT sq(11)
SUB Fill (a())
    t$(3) = "three"
    PRINT t$(3); UBOUND(t$); a(4); "|"
END SUB
