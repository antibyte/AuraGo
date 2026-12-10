'$DIALECT: QB
' qb_gfx_mode13: the default SCREEN 13 palette as a 16 x 16 grid of all 256 entries, then PALETTE changes entries 0 and 255 (P4c F4)
PRINT "SCREEN 13: 256 colours"
SCREEN 13
FOR c = 0 TO 255
    x = (c MOD 16) * 20
    y = (c \ 16) * 12
    LINE (x, y)-(x + 18, y + 10), c, BF
NEXT
PALETTE 0, &H100808
PALETTE 255, &H3F3F00
