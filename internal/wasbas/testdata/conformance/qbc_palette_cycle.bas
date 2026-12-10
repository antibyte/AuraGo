'$DIALECT: QB
' qbc_palette_cycle: a 24-step hue table built from 0-63 parts with SELECT CASE, concentric CIRCLE rings in colours 32-55, then 30 frames of PALETTE rotation, each ended by WAIT &H3DA, 8
DEFINT A-Z
CONST STEPS = 24, FRAMES = 30
DIM hue(STEPS - 1) AS LONG
FOR i = 0 TO STEPS - 1
    s = (i MOD 4) * 16
    SELECT CASE i \ 4
        CASE 0
            r = 63: g = s: b = 0
        CASE 1
            r = 63 - s: g = 63: b = 0
        CASE 2
            r = 0: g = 63: b = s
        CASE 3
            r = 0: g = 63 - s: b = 63
        CASE 4
            r = s: g = 0: b = 63
        CASE ELSE
            r = 63: g = 0: b = 63 - s
    END SELECT
    hue(i) = 65536 * b + 256& * g + r
NEXT i
PRINT "Hue table:" + STR$(STEPS) + " entries"
PRINT "Entries 0, 4, 8, 12, 16, 20:" + STR$(hue(0)) + STR$(hue(4)) + STR$(hue(8)) + STR$(hue(12)) + STR$(hue(16)) + STR$(hue(20))
PRINT "Entry 6:" + STR$(hue(6))
PRINT "After" + STR$(FRAMES) + " frames colour 32 shows hue" + STR$(FRAMES MOD STEPS)
SCREEN 13
FOR i = 0 TO STEPS - 1
    PALETTE 32 + i, hue(i)
NEXT i
FOR rad = 2 TO 96
    CIRCLE (160, 100), rad, 32 + (rad \ 4) MOD STEPS
NEXT rad
FOR f = 1 TO FRAMES
    FOR i = 0 TO STEPS - 1
        PALETTE 32 + i, hue((i + f) MOD STEPS)
    NEXT i
    WAIT &H3DA, 8
NEXT f
LOCATE 25, 13: PRINT "PALETTE CYCLE";
