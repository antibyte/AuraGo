'$DIALECT: QB
' qb_gfx_text: PRINT, CLS, COLOR and LOCATE on the graphics screen with the original 8x8 font: glyph pixels, colours, zones, the pending wrap, scrolling, glyph rows in mode 12, box glyphs, the hollow box and error 5 (P4c F3b)
ON ERROR GOTO Trap
SCREEN 12
COLOR 10
PRINT "H"
m$ = STR$(POINT(1, 0)) + STR$(POINT(1, 15)) + STR$(POINT(3, 6)) + STR$(POINT(3, 7)) + STR$(POINT(3, 5))
COLOR 16
LOCATE 31, 1
LOCATE 1, 81
CLS 3
SCREEN 13
Scene
a$ = STR$(POINT(3, 0)) + STR$(POINT(2, 0)) + STR$(POINT(1, 4)) + STR$(POINT(5, 4)) + STR$(POINT(6, 4)) + STR$(POINT(3, 7)) + STR$(POINT(12, 3)) + STR$(POINT(113, 0)) + STR$(POINT(117, 0)) + STR$(POINT(117, 1))
b$ = STR$(POINT(0, 8)) + STR$(POINT(7, 15)) + STR$(POINT(9, 8)) + STR$(POINT(9, 9)) + STR$(POINT(13, 9)) + STR$(POINT(11, 10)) + STR$(POINT(16, 11)) + STR$(POINT(23, 11)) + STR$(POINT(16, 10))
c$ = STR$(POINT(305, 186)) + STR$(POINT(307, 186)) + STR$(POINT(307, 188)) + STR$(POINT(314, 191)) + STR$(POINT(313, 191)) + STR$(POINT(1, 194)) + STR$(POINT(4, 195)) + STR$(POINT(3, 195)) + STR$(POINT(100, 196)) + STR$(POINT(305, 194))
SCREEN 0
PRINT "glyph rows of mode 12:"; m$
PRINT "errors:"; e$
PRINT "row 1:"; a$
PRINT "row 2:"; b$
PRINT "wrap and scroll:"; c$
SCREEN 13
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    COLOR 14, 1
    CLS
    PRINT "Q"
    PRINT "A", "B"
    PRINT CHR$(219); CHR$(1); CHR$(196)
    LOCATE 25, 39
    PRINT "xy";
    COLOR 14, 2
    PRINT "z";
END SUB
