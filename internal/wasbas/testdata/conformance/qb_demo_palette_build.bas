'$DIALECT: QB
' qb_demo_palette_build: a 256-entry fire ramp built from 0-63 parts as 65536 * b + 256 * g + r and set with PALETTE in SCREEN 13; POINT still reads indexes, and a part above 63 raises error 5 (P4c L1)
DEFINT A-Z
DECLARE FUNCTION Fire& (i)
PRINT "fire 0, 64, 128, 192, 255:" + STR$(Fire&(0)) + STR$(Fire&(64)) + STR$(Fire&(128)) + STR$(Fire&(192)) + STR$(Fire&(255))
ON ERROR GOTO Trap
SCREEN 13
FOR i = 0 TO 255
    PALETTE i, Fire&(i)
NEXT i
FOR x = 0 TO 255
    LINE (x, 0)-(x, 9), x
NEXT x
p1 = POINT(0, 0): p2 = POINT(200, 5): p3 = POINT(255, 9): p4 = POINT(300, 5)
PALETTE 1, 64
SCREEN 0
PRINT "POINT:" + STR$(p1) + STR$(p2) + STR$(p3) + STR$(p4)
PRINT "PALETTE 1, 64: error" + STR$(e)
END
Trap:
e = ERR
RESUME NEXT

FUNCTION Fire& (i)
    r = i \ 2
    IF r > 63 THEN r = 63
    g = (i - 64) \ 2
    IF g < 0 THEN g = 0
    IF g > 63 THEN g = 63
    b = (i - 160) \ 2
    IF b < 0 THEN b = 0
    IF b > 63 THEN b = 63
    Fire& = 65536 * b + 256& * g + r
END FUNCTION
