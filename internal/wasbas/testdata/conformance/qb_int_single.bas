'$DIALECT: QB
' qb_int_single: / and ^ give SINGLE, a 9-digit literal is DOUBLE, # makes DOUBLE
PRINT 10 / 4; 1 / 8; "|"
PRINT 1 / 3; "|"
PRINT 1# / 3; "|"
PRINT 2 ^ 0.5; "|"
x = 3.14159265
y# = 3.14159265
PRINT x; y#; "|"
z = 1.5 * 2
PRINT z; "|"
