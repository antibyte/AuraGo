'$DIALECT: QB
' qb_demo_hud_text: the demo HUD in SCREEN 13: COLOR, LOCATE, PRINT and PRINT USING draw 8x8 glyphs into the frame and nothing reaches stdout; a ';' on the last row avoids a scroll; POINT finds the glyphs (P4c L1)
DEFINT A-Z
DECLARE FUNCTION Lit (x0, y0, w, h, c)
PRINT "stdout before SCREEN 13"
SCREEN 13
COLOR 14
LOCATE 1, 1
PRINT USING "##.# fps"; 60;
LOCATE 25, 33
PRINT "H=HUD";
LOCATE 2, 2
PRINT "-";
fps = Lit(0, 0, 64, 8, 14)
help = Lit(256, 192, 40, 8, 14)
dash = Lit(8, 8, 8, 8, 14)
dashAt = POINT(9, 11)
beside = Lit(64, 0, 256, 8, 14)
COLOR 0
LOCATE 1, 1
PRINT SPACE$(8);
gone = Lit(0, 0, 64, 8, 14)
SCREEN 0
IF fps > 0 AND help > 0 THEN PRINT "fps and help text drawn" ELSE PRINT "text missing"
PRINT "dash pixels:" + STR$(dash) + ", at (9, 11):" + STR$(dashAt)
PRINT "right of the fps text:" + STR$(beside)
PRINT "after the spaces:" + STR$(gone)

FUNCTION Lit (x0, y0, w, h, c)
    n = 0
    FOR y = y0 TO y0 + h - 1
        FOR x = x0 TO x0 + w - 1
            IF POINT(x, y) = c THEN n = n + 1
        NEXT x
    NEXT y
    Lit = n
END FUNCTION
