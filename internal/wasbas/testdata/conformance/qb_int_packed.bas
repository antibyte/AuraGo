'$DIALECT: QB
' qb_int_packed: a DEFINT array is Short (16-bit storage); CINT values, REDIM PRESERVE, and a runtime store of 32768 raises 6
' expect-error: 6 @ 23
DEFINT A-Z
REDIM s(3)
FOR i = 0 TO 3
    s(i) = CINT(i * 1000.4)
NEXT i
s(0) = CINT(-32767.6)
PRINT s(0); s(1); s(2); s(3); "|"
REDIM PRESERVE s(5)
s(5) = 32767
PRINT UBOUND(s); s(0); s(3); s(4); s(5); "|"
DIM t(2) AS INTEGER
t(1) = -1
t(2) = s(5)
PRINT t(1) + t(2); "|"
x& = 32767
s(4) = x&
PRINT s(4); "|"
x& = x& + 1
PRINT "storing"; x&; "|"
s(4) = x&
PRINT "never"
