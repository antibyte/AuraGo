'$DIALECT: QB
' qb_gfx_frames: a per-pixel PSET effect over four frames, each shown by the classic frame sync pair WAIT &H3DA, 8, 8 / WAIT &H3DA, 8 (P4c F4)
DEFINT A-Z
PRINT "four frames"
SCREEN 13
FOR f = 0 TO 3
    FOR y = 0 TO 79
        FOR x = 0 TO 127
            PSET (96 + x, 60 + y), 32 + ((x XOR y) + f * 8) MOD 216
        NEXT
    NEXT
    WAIT &H3DA, 8, 8
    WAIT &H3DA, 8
NEXT
