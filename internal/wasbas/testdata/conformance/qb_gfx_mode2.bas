'$DIALECT: QB
' qb_gfx_mode2: a SCREEN 2 scene (640 x 200, two colours): four line styles, a frame, a circle with the default 0.4167 aspect and one with aspect 1, a framed box and 80-column text (P4c F4)
PRINT "SCREEN 2: two colours"
SCREEN 2
LINE (10, 10)-(630, 10), , , &HAAAA
LINE (10, 14)-(630, 14), , , &HCCCC
LINE (10, 18)-(630, 18), , , &HF0F0
LINE (10, 22)-(630, 22), , , &HFF00
LINE (10, 30)-(630, 190), , B
CIRCLE (160, 110), 60
CIRCLE (320, 110), 60, , , , 1
LINE (400, 60)-(600, 160), , BF
LINE (420, 80)-(580, 140), 0, BF
LOCATE 23, 3
PRINT "MODE 2: 640 x 200 pixels, 80 columns of the 8x8 font"
