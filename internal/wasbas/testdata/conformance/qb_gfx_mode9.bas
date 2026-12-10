'$DIALECT: QB
' qb_gfx_mode9: the whole original font in SCREEN 9 (640 x 350, 8x14 cells): units 32-126, the 20 box and block characters, the hollow box, a frame of box glyphs that join, and a filled circle with the 0.7292 aspect (P4c F4)
PRINT "SCREEN 9: the font"
SCREEN 9
COLOR 14, 1
CLS
FOR u = 32 TO 126
    PRINT CHR$(u);
NEXT
PRINT
FOR u = 176 TO 254
    SELECT CASE u
        CASE 176 TO 180, 191 TO 197, 217 TO 223, 254
            PRINT CHR$(u); " ";
    END SELECT
NEXT
PRINT CHR$(1)
COLOR 15
LOCATE 6, 10
PRINT CHR$(218); STRING$(20, 196); CHR$(191)
FOR r = 7 TO 9
    LOCATE r, 10
    PRINT CHR$(179); STRING$(20, 32); CHR$(179)
NEXT
LOCATE 10, 10
PRINT CHR$(192); STRING$(20, 196); CHR$(217)
CIRCLE (480, 250), 80, 12
PAINT (480, 250), 4, 12
