'$DIALECT: QB
' qbc_tile_floor: a perspective tile floor in SCREEN 2: integer row depths, 17 rays to a vanishing point, curve-stitching corners and a checker rug filled with PAINT
DEFINT A-Z
CONST HORIZON = 60, VX = 320
DIM rowY(7)
t$ = ""
FOR k = 1 TO 7
    rowY(k) = HORIZON + (140 * k * k) \ 64
    t$ = t$ + STR$(rowY(k))
NEXT k
PRINT "Floor rows:" + t$
n = 0
FOR k = 0 TO 16
    xb = -320 + k * 80
    IF xb >= 0 AND xb <= 639 THEN n = n + 1
NEXT k
PRINT "Rays reaching the bottom edge:" + STR$(n) + " of 17"
SCREEN 2
LINE (0, HORIZON)-(639, HORIZON), 1
FOR k = 1 TO 7
    LINE (0, rowY(k))-(639, rowY(k)), 1
NEXT k
FOR k = 0 TO 16
    LINE (VX, HORIZON)-(-320 + k * 80, 199), 1
NEXT k
FOR i = 0 TO 15
    LINE (i * 20, 0)-(0, (15 - i) * 3), 1
    LINE (639 - i * 20, 0)-(639, (15 - i) * 3), 1
NEXT i
PAINT (330, 126), 1
PAINT (305, 152), 1
PAINT (400, 152), 1
PAINT (340, 185), 1
LOCATE 2, 36: PRINT "TILE FLOOR";
