'$DIALECT: QB
' qb_gfx_mode12: a SCREEN 12 scene (640 x 480, 8x16 cells): a pie of five arcs with radius lines, six concentric circles, a grid of PSET dots and a text row (P4c F4)
PRINT "SCREEN 12: 640 x 480"
SCREEN 12
CIRCLE (320, 240), 150, 9, -.5, -1.7
CIRCLE (320, 240), 150, 10, -1.7, -2.9
CIRCLE (320, 240), 150, 11, -2.9, -4.1
CIRCLE (320, 240), 150, 12, -4.1, -5.3
CIRCLE (320, 240), 150, 13, -5.3, -.5
FOR r = 10 TO 60 STEP 10
    CIRCLE (80, 400), r, r \ 10 + 1
NEXT
FOR y = 20 TO 100 STEP 8
    FOR x = 500 TO 620 STEP 8
        PSET (x, y), 14
    NEXT
NEXT
LOCATE 2, 2
PRINT "MODE 12: 30 rows of 80 columns, 16 colours"
