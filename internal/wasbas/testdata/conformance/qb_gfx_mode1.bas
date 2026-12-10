'$DIALECT: QB
' qb_gfx_mode1: a SCREEN 1 scene in the four colours: a frame, a box in a PALETTE-changed entry, a white circle filled cyan, a dashed box and text (P4c F4)
PRINT "SCREEN 1: four colours"
SCREEN 1
PALETTE 2, &H2A1500
LINE (0, 0)-(319, 199), 1, B
LINE (20, 20)-(140, 100), 2, BF
CIRCLE (230, 70), 50, 3
PAINT (230, 70), 1, 3
LINE (20, 120)-(300, 180), 3, B, &HF0F0
LOCATE 20, 5
PRINT "MODE 1"
