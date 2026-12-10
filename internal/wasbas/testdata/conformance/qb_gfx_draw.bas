'$DIALECT: QB
' qb_gfx_draw: DRAW moves with counts, M absolute and relative, the B and N prefixes, S, A, TA 90, C, P, lower case and the pen as last point; X, = and bad values raise error 5 (P4c F3b)
ON ERROR GOTO Trap
DRAW "R1"
SCREEN 13
Scene
a$ = STR$(POINT(7, 5)) + STR$(POINT(10, 10)) + STR$(POINT(15, 10)) + STR$(POINT(15, 15)) + STR$(POINT(10, 15)) + STR$(POINT(12, 12))
b$ = STR$(POINT(30, 10)) + STR$(POINT(32, 8)) + STR$(POINT(34, 6)) + STR$(POINT(36, 8)) + STR$(POINT(38, 10)) + STR$(POINT(34, 10)) + STR$(POINT(20, 10))
c$ = STR$(POINT(54, 10)) + STR$(POINT(55, 10)) + STR$(POINT(65, 10)) + STR$(POINT(60, 15)) + STR$(POINT(65, 15))
d$ = STR$(POINT(67, 10)) + STR$(POINT(70, 7)) + STR$(POINT(80, 7)) + STR$(POINT(83, 10))
f$ = STR$(POINT(105, 25)) + STR$(POINT(101, 21)) + STR$(POINT(109, 29)) + STR$(POINT(110, 25)) + STR$(POINT(111, 25))
g$ = STR$(POINT(123, 12)) + STR$(POINT(125, 20)) + STR$(POINT(132, 10)) + STR$(POINT(131, 11)) + STR$(POINT(130, 12)) + STR$(POINT(131, 12))
DRAW "X"
DRAW "="
DRAW "Q"
DRAW "S0"
DRAW "A4"
DRAW "TA361"
DRAW "C256"
DRAW "M5"
SCREEN 0
PRINT "square:"; a$
PRINT "diagonals:"; b$
PRINT "scale, N:"; c$
PRINT "turns:"; d$
PRINT "paint:"; f$
PRINT "M, case, pen:"; g$
PRINT "errors:"; e$
SCREEN 13
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    DRAW "BM5,5 R2"
    PSET (10, 10), 1
    DRAW "C2 R5 D5 L5 U5"
    DRAW "BM30,10 C3 E4 F4"
    DRAW "BM50,10 S8 C4 R2"
    DRAW "S4 BM60,10 NR5 D5"
    DRAW "BM70,10 A1 C5 U3 A0"
    DRAW "BM80,10 TA90 C6 R3 TA0"
    DRAW "BM100,20 C7 R10 D10 L10 U10 BM+5,+5 P8,7"
    DRAW "BM120,10 C9 M+3,+2 M125,20"
    DRAW "bm130,10 c10 r2;g2"
    PSET STEP(1, 0), 11
END SUB
