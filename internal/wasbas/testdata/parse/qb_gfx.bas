'$DIALECT: QB
' qb_gfx: the QB graphics statements of P4c F2 become QBCallStmt nodes; the forms WasBas lacks are WB4105.
SCREEN 13
PSET (10, 20), 4
PSET STEP(1, -1)
PRESET (3, 4)
LINE (0, 0)-(319, 199), 15
LINE -(5, 6)
LINE STEP(1, 1)-STEP(2, 2), , BF
LINE (0, 0)-(9, 9), 2, B, &HF0F0
CIRCLE (160, 100), 50
CIRCLE STEP(0, 0), 20, 3, , 3.14, 0.5
PAINT (5, 5), 2, 15
PAINT STEP(1, 1)
DRAW "U10 R10"
PALETTE 1, 63
PALETTE
c = POINT(1, 2)
SCREEN 13, 0
PAINT (5, 5), 1, 2, "x"
PALETTE USING pal
VIEW (10, 10)-(100, 100)
VIEW PRINT 1 TO 20
GET (0, 0)-(9, 9), buf
LINE (0, 0)-(9, 9), 2, X
