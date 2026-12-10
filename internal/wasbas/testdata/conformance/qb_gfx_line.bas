'$DIALECT: QB
' qb_gfx_line: LINE draws Bresenham lines with both ends, B and BF boxes, the style mask, STEP and the last point; WAIT syncs the frame (P4c F3a)
SCREEN 13
Scene
FOR x = 0 TO 6
    FOR y = 0 TO 2
        IF POINT(x, y) = 4 THEN a$ = a$ + STR$(y)
    NEXT
NEXT
b$ = STR$(POINT(9, 10)) + STR$(POINT(10, 10)) + STR$(POINT(11, 10)) + STR$(POINT(20, 10)) + STR$(POINT(21, 10)) + STR$(POINT(10, 14)) + STR$(POINT(10, 15))
FOR x = 30 TO 37
    c$ = c$ + STR$(POINT(x, 0))
NEXT
d$ = STR$(POINT(40, 0)) + STR$(POINT(42, 0)) + STR$(POINT(44, 3)) + STR$(POINT(40, 2)) + STR$(POINT(44, 1)) + STR$(POINT(42, 1)) + STR$(POINT(42, 2))
d$ = d$ + " |" + STR$(POINT(50, 0)) + STR$(POINT(52, 2)) + STR$(POINT(54, 3)) + STR$(POINT(55, 3))
e$ = STR$(POINT(55, 5)) + STR$(POINT(56, 5)) + STR$(POINT(59, 5)) + STR$(POINT(60, 5))
f$ = STR$(POINT(319, 190)) + STR$(POINT(319, 193)) + STR$(POINT(310, 195)) + STR$(POINT(311, 195))
SCREEN 0
PRINT "bresenham:"; a$
PRINT "omitted first point:"; b$
PRINT "style:"; c$
PRINT "boxes:"; d$
PRINT "step:"; e$
PRINT "clipped:"; f$
SCREEN 13
Scene
WAIT &H3DA, 8
END

SUB Scene
    LINE (0, 0)-(6, 2), 4
    LINE (20, 10)-(10, 10), 5
    LINE -(10, 14)
    LINE (30, 0)-(37, 0), 6, , &HCCCC
    LINE (40, 0)-(44, 3), 7, B
    LINE (50, 0)-(54, 3), 8, BF
    LINE STEP(2, 2)-STEP(3, 0), 9
    LINE (300, 190)-(330, 190), 10
    LINE -STEP(-20, 5), 12
    PSET STEP(1, 0), 13
END SUB
