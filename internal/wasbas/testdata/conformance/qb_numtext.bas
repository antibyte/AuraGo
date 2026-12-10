'$DIALECT: QB
' qb_numtext: PRINT and WRITE show a SINGLE with 7 digits and a DOUBLE with 16, no 0 before the point, and E or D forms
PRINT 0.5; -0.25; 2 / 3; "|"
PRINT 2# / 3; 1# / 8; "|"
PRINT 1E+10; 1E-07; 1E-08; -1E-20; "|"
x! = 9999999
y! = 12345678
PRINT x!; x! + 1; y!; "|"
PRINT 1D+20; 1D-16; -1D-17; 123456789012345678#; "|"
WRITE 0.5, -1E+10, 2# / 3
