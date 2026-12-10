'$DIALECT: QB
' qb_gfx_mode7: a SCREEN 7 scene: the 16 colours as bars, text in every colour on a blue background, a DRAW house and a PRESET dot (P4c F4)
PRINT "SCREEN 7: sixteen colours"
SCREEN 7
FOR c = 0 TO 15
    LINE (c * 20, 0)-(c * 20 + 19, 99), c, BF
NEXT
COLOR 15, 1
LOCATE 15, 3
PRINT "COLOURS";
FOR c = 2 TO 15
    COLOR c
    PRINT CHR$(64 + c);
NEXT
DRAW "BM160,180 C14 U20 E10 F10 D20 L20"
PRESET (10, 10)
