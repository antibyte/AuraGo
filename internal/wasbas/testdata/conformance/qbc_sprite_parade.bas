'$DIALECT: QB
' qbc_sprite_parade: three 8x8 sprites from DATA strings with a colour key, their pixel and colour counts, then a four-frame parade in SCREEN 13 drawn with LINE BF blocks and one WAIT &H3DA, 8 per frame
DEFINT A-Z
CONST SPRITES = 3, MARCHERS = 5, FRAMES = 4
DIM spr$(SPRITES - 1, 7), nm$(SPRITES - 1), ink(1 TO 4)
ink(1) = 4: ink(2) = 14: ink(3) = 15: ink(4) = 1
FOR s = 0 TO SPRITES - 1
    READ nm$(s)
    px = 0: used$ = ""
    FOR r = 0 TO 7
        READ spr$(s, r)
        FOR c = 1 TO 8
            ch$ = MID$(spr$(s, r), c, 1)
            IF ch$ <> "." THEN
                px = px + 1
                IF INSTR(used$, ch$) = 0 THEN used$ = used$ + ch$
            END IF
        NEXT c
    NEXT r
    PRINT nm$(s) + ":" + STR$(px) + " pixels in" + STR$(LEN(used$)) + " colour(s)"
NEXT s
PRINT "Parade:" + STR$(MARCHERS) + " sprites," + STR$(FRAMES) + " frames"
SCREEN 13
FOR f = 0 TO FRAMES - 1
    FOR b = 0 TO 15
        LINE (0, b * 13)-(319, b * 13 + 12), 16 + b, BF
    NEXT b
    LINE (0, 170)-(319, 199), 2, BF
    FOR i = 0 TO MARCHERS - 1
        s = i MOD SPRITES
        x0 = 10 + i * 62 + f * 4
        y0 = 120 + (i MOD 2) * 16 - (f MOD 2) * 4
        FOR r = 0 TO 7
            FOR c = 1 TO 8
                k = INSTR("RYWB", MID$(spr$(s, r), c, 1))
                IF k > 0 THEN LINE (x0 + c * 3 - 3, y0 + r * 3)-(x0 + c * 3 - 1, y0 + r * 3 + 2), ink(k), BF
            NEXT c
        NEXT r
    NEXT i
    WAIT &H3DA, 8
NEXT f
LOCATE 2, 14: PRINT "SPRITE PARADE";
DATA "bug", "..Y..Y..", "...YY...", "..YYYY..", ".YRYYRY.", "YYYYYYYY", "Y.YYYY.Y", "Y.Y..Y.Y", "...YY..."
DATA "ghost", "..WWWW..", ".WWWWWW.", "WWBWWBWW", "WWBWWBWW", "WWWWWWWW", "WWWWWWWW", "WW.WW.WW", "W..WW..W"
DATA "heart", "........", ".RR..RR.", "RRRRRRRR", "RRRRRRRR", ".RRRRRR.", "..RRRR..", "...RR...", "........"
