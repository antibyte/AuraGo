'$DIALECT: QB
' qb_gfx_paint: PAINT fills 4-connected regions up to the border colour (default: the paint colour) and stops at its own colour; PALETTE keeps the indexes POINT reads (P4c F3a)
ON ERROR GOTO Trap
PALETTE 1, 0
SCREEN 13
Scene
a$ = STR$(POINT(20, 20)) + STR$(POINT(11, 11)) + STR$(POINT(29, 29)) + STR$(POINT(10, 20)) + STR$(POINT(9, 20)) + STR$(POINT(31, 20))
b$ = STR$(POINT(41, 11)) + STR$(POINT(49, 29)) + STR$(POINT(50, 20)) + STR$(POINT(51, 11)) + STR$(POINT(59, 29)) + STR$(POINT(61, 20))
c$ = STR$(POINT(70, 20)) + STR$(POINT(71, 11)) + STR$(POINT(79, 29)) + STR$(POINT(80, 20)) + STR$(POINT(81, 20)) + STR$(POINT(89, 29))
d$ = STR$(POINT(120, 20)) + STR$(POINT(120, 13)) + STR$(POINT(120, 12)) + STR$(POINT(120, 11)) + STR$(POINT(129, 16)) + STR$(POINT(129, 20)) + STR$(POINT(131, 20))
PALETTE 256, 0
PALETTE 1, &H400000
PALETTE 1, -1
PAINT (5, 5), 256
PALETTE
SCREEN 0
PRINT "box:"; a$
PRINT "two halves:"; b$
PRINT "border start, own-colour wall:"; c$
PRINT "ellipse:"; d$
PRINT "errors:"; e$
SCREEN 13
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    LINE (10, 10)-(30, 30), 4, B
    PAINT (20, 20), 2, 4
    LINE (40, 10)-(60, 30), 5, B
    LINE (50, 10)-(50, 30), 5
    PAINT (45, 20), 5
    PAINT STEP(10, 0), 6, 5
    LINE (70, 10)-(90, 30), 7, B
    PAINT (70, 20), 9, 7
    LINE (80, 11)-(80, 29), 3
    PAINT (75, 20), 3, 7
    CIRCLE (120, 20), 10, 8
    PAINT (120, 20), 10, 8
    PALETTE 2, &H3F0010
    PALETTE 6, &H0F2A3F
END SUB
